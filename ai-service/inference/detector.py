"""Anomaly detection per target (hybrid: Isolation Forest + aturan availability).

1. Aturan availability (selalu aktif, juga saat cold start):
   - failure rate tinggi / probe gagal beruntun  -> TARGET_DOWN / HTTP_ERROR / INTERMITTENT_FAILURE
   - latency p95 mendekati timeout               -> HIGH_LATENCY
2. Isolation Forest per target (unsupervised). Skor = -score_samples() yaitu skor anomali
   Liu et al. (0..1, makin tinggi makin anomali).
   - Target yang punya model dari tim AI (probe_models.py): model itu menilai tiap sampel probe;
     window ditandai bila minimal satu sampelnya anomali.
   - Target lain: dilatih on-the-fly dari window-window baseline target itu (default 6 jam terakhir).
   Output model hanya dianggap anomali bila juga lolos "gate" signifikansi praktis
   (robust z-score + rasio terhadap median baseline) supaya fluktuasi kecil pada
   baseline yang sangat stabil tidak menjadi incident. Model tim AI memang selalu menandai
   +-1-2,5% sampel normal (parameter contamination), jadi gate ini wajib untuk keduanya.
   Sebaliknya, skor Isolation Forest mentok begitu nilai keluar dari rentang data latih (latency 3x dan
   40x bisa berskor sama) dan bisa tetap di bawah ambang. Karena itu metrik yang lolos gate DAN melebihi
   semua window baseline dianggap outlier walaupun model tidak menandainya (ABOVE_BASELINE_RANGE).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from .backend import MonitoringTarget
from .config import InferenceSettings
from .probe_models import ProbeModel
from .timeseries import MODEL_FEATURES, to_model_vector

SEVERITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}

INCIDENT_LABEL = {
    "TARGET_DOWN": "Target down",
    "HTTP_ERROR": "HTTP error responses",
    "INTERMITTENT_FAILURE": "Intermittent probe failures",
    "HIGH_LATENCY": "High latency",
    "LATENCY_INSTABILITY": "Unstable latency",
}

MIN_BASELINE_COVERAGE = 0.5
MAX_FLAGGED_SAMPLES = 10
# Di data latih model hanya menandai 1-2,5% sampel. Jauh di atas itu pada baseline = kondisi jaringan
# sudah berbeda dari data latih dan model perlu dilatih ulang.
DRIFT_FLAGGED_RATIO = 0.2


@dataclass
class Detection:
    is_anomaly: bool
    anomaly_score: float | None
    features: dict
    reason_codes: list[str] = field(default_factory=list)
    severity: str | None = None
    incident_type: str | None = None
    title: str | None = None
    description: str | None = None


@dataclass
class _Candidate:
    incident_type: str
    severity: str
    score: float
    summary: str


def _robust(values: list[float], floor: float) -> tuple[float, float]:
    arr = np.asarray(values, dtype=float)
    med = float(np.median(arr))
    mad = float(np.median(np.abs(arr - med)))
    return med, max(1.4826 * mad, floor)


def _vals(rows: list[dict], key: str) -> list[float]:
    return [float(r[key]) for r in rows if r.get(key) is not None]


def _clip01(x: float) -> float:
    return float(min(1.0, max(0.0, x)))


def _model_score(baseline: list[dict], current: dict, s: InferenceSettings) -> dict:
    X = np.asarray([to_model_vector(b) for b in baseline], dtype=float)
    x = np.asarray([to_model_vector(current)], dtype=float)
    degenerate = bool(np.all(np.ptp(X, axis=0) == 0))
    model = IsolationForest(
        n_estimators=s.if_n_estimators, contamination="auto", random_state=s.random_state, n_jobs=1
    ).fit(X)
    base_scores = -model.score_samples(X)
    score = float(-model.score_samples(x)[0])
    thr = max(s.if_min_score_threshold, float(np.quantile(base_scores, 0.99)))
    return {
        "ifScore": round(_clip01(score), 4),
        "threshold": round(thr, 4),
        "flag": score > thr,
        "degenerateBaseline": degenerate,
        "baselineScoreP50": round(float(np.median(base_scores)), 4),
    }


def summarize_probe_scores(model: ProbeModel, scored: pd.DataFrame, window_start: float) -> dict | None:
    """Ringkas skor per sampel menjadi info model untuk window kini. None bila window tanpa sampel."""
    in_window = scored.index > window_start
    cur, base = scored[in_window], scored[~in_window]
    if cur.empty:
        return None
    flagged = cur[cur["flag"] == 1].sort_values("score", ascending=False)
    return {
        "ifScore": round(_clip01(cur["score"].max()), 4),
        "threshold": round(model.threshold, 4),
        "flag": len(flagged) > 0,
        "probeModel": model.key,
        "inputFeatures": model.columns,
        "scoredSamples": len(cur),
        "flaggedSamples": len(flagged),
        "topFlagged": [{"timestamp": float(ts), "durationMs": round(float(r.duration_ms), 2),
                        "score": round(float(r.score), 4)}
                       for ts, r in flagged.head(MAX_FLAGGED_SAMPLES).iterrows()],
        "baselineFlaggedRatio": round(float(base["flag"].mean()), 4) if len(base) else None,
    }


def _gate(baseline: list[dict], cur: dict) -> tuple[list[str], dict, float, bool]:
    """Cek signifikansi praktis terhadap baseline.

    Return (reason codes, stats, rasio latency maks, ada metrik yang lolos & melebihi semua window baseline).
    """
    reasons: list[str] = []
    stats: dict = {}
    max_ratio = 1.0
    above_range = False
    for key, code in (("latencyMeanMs", "LATENCY_SPIKE"), ("latencyP95Ms", "LATENCY_SPIKE")):
        base = _vals(baseline, key)
        if not base or cur.get(key) is None:
            continue
        med, scale = _robust(base, floor=max(5.0, 0.1 * np.median(base)))
        val = float(cur[key])
        z = (val - med) / scale
        ratio = val / med if med > 0 else math.inf
        stats[key + "BaselineMedian"] = round(med, 2)
        stats[key + "RobustZ"] = round(z, 2)
        if z >= 3 and ratio >= 1.5 and val - med >= 20:
            max_ratio = max(max_ratio, ratio)
            above_range |= val > max(base)
            if code not in reasons:
                reasons.append(code)
    base_std = _vals(baseline, "latencyStdMs")
    if base_std and cur.get("latencyStdMs") is not None:
        med, scale = _robust(base_std, floor=max(5.0, 0.1 * np.median(base_std)))
        val = float(cur["latencyStdMs"])
        z = (val - med) / scale
        stats["latencyStdMsBaselineMedian"] = round(med, 2)
        stats["latencyStdMsRobustZ"] = round(z, 2)
        if z >= 3 and (med <= 0 or val / med >= 2) and val - med >= 20:
            reasons.append("LATENCY_JITTER")
            above_range |= val > max(base_std)
    base_fr = _vals(baseline, "failureRate")
    if base_fr and cur.get("failureRate") is not None:
        med, scale = _robust(base_fr, floor=0.05)
        val = float(cur["failureRate"])
        stats["failureRateBaselineMedian"] = round(med, 4)
        if (val - med) / scale >= 3 and val - med >= 0.1:
            reasons.append("ELEVATED_FAILURE_RATE")
            above_range |= val > max(base_fr)
    return reasons, stats, max_ratio, above_range


def detect(target: MonitoringTarget, current: dict, baseline: list[dict], s: InferenceSettings,
           probe: dict | None = None) -> Detection:
    """`probe`: hasil `summarize_probe_scores` bila target punya model dari tim AI."""
    features = dict(current)
    is_http = target.probe_type in ("HTTP", "HTTPS")

    if not current.get("samples"):
        reasons = ["NO_DATA"]
        if current.get("exporterUpRatio") == 0:
            reasons.append("EXPORTER_DOWN")
        features["detector"] = "none"
        return Detection(False, None, features, reasons)

    reasons: list[str] = []
    cands: list[_Candidate] = []
    fr = float(current.get("failureRate") or 0.0)
    consec = int(current.get("maxConsecutiveFailures") or 0)
    samples = int(current["samples"])
    http_err = float(current.get("httpErrorRate") or 0.0)
    timeout_ms = float(current["timeoutMs"])

    # --- 1. Aturan availability -------------------------------------------------
    if fr >= 0.8 or (current.get("lastProbeFailed") and consec >= 3 and consec >= 0.5 * samples):
        http_issue = is_http and http_err >= 0.5
        reasons += ["HTTP_ERROR_STATUS" if http_issue else "TARGET_UNREACHABLE", "HIGH_FAILURE_RATE"]
        cands.append(_Candidate(
            "HTTP_ERROR" if http_issue else "TARGET_DOWN", "CRITICAL", 0.9 + 0.1 * fr,
            f"{fr:.0%} of probes failed ({consec} consecutive)"
            + (f", last HTTP status {current.get('lastHttpStatus')}" if http_issue else ""),
        ))
    elif fr >= 0.2 or consec >= 3:
        http_issue = is_http and http_err >= 0.2
        reasons.append("ELEVATED_FAILURE_RATE")
        if consec >= 3:
            reasons.append("CONSECUTIVE_FAILURES")
        if http_issue:
            reasons.append("HTTP_ERROR_STATUS")
        cands.append(_Candidate(
            "HTTP_ERROR" if http_issue else "INTERMITTENT_FAILURE",
            "HIGH" if fr >= 0.5 else "MEDIUM", 0.6 + 0.3 * fr,
            f"{fr:.0%} of probes failed (max {consec} consecutive)",
        ))

    p95 = current.get("latencyP95Ms")
    if p95 is not None and p95 >= 0.8 * timeout_ms:
        reasons.append("LATENCY_NEAR_TIMEOUT")
        cands.append(_Candidate(
            "HIGH_LATENCY", "HIGH", 0.7 + 0.3 * min(1.0, p95 / timeout_ms),
            f"p95 latency {p95:.0f} ms is close to the {timeout_ms:.0f} ms timeout",
        ))

    # --- 2. Isolation Forest + gate --------------------------------------------
    usable = [b for b in baseline if b.get("samples") and (b.get("coverage") or 0) >= MIN_BASELINE_COVERAGE]
    model_info: dict = {"baselineWindows": len(usable), "inputFeatures": MODEL_FEATURES}
    model_score: float | None = None
    if probe:
        model_info.update({k: v for k, v in probe.items() if k != "flag"},
                          detector="pretrained_isolation_forest+rules", modelFlag=probe["flag"])
        model_score = probe["ifScore"]
        if (probe["baselineFlaggedRatio"] or 0) > DRIFT_FLAGGED_RATIO:
            reasons.append("MODEL_DRIFT")
    if len(usable) >= s.min_baseline_windows:
        m = probe or _model_score(usable, current, s)
        gate_reasons, gate_stats, ratio, above_range = _gate(usable, current)
        model_score = m["ifScore"]
        flagged = m["flag"] or m.get("degenerateBaseline", False) or above_range
        if not probe:
            model_info.update({k: v for k, v in m.items() if k != "flag"},
                              detector="isolation_forest+rules", modelFlag=m["flag"])
        model_info["gateReasons"] = gate_reasons
        features["baseline"] = gate_stats
        if flagged and gate_reasons:
            for r in gate_reasons:
                if r not in reasons:
                    reasons.append(r)
            reasons.append("MODEL_OUTLIER" if m["flag"] else "ABOVE_BASELINE_RANGE")
            if "LATENCY_SPIKE" in gate_reasons:
                itype, summary = "HIGH_LATENCY", (
                    f"latency is {ratio:.1f}x the baseline median "
                    f"({current.get('latencyMeanMs')} ms vs {gate_stats.get('latencyMeanMsBaselineMedian')} ms)"
                )
            elif "LATENCY_JITTER" in gate_reasons:
                itype, summary = "LATENCY_INSTABILITY", (
                    f"latency std-dev {current.get('latencyStdMs')} ms vs baseline "
                    f"{gate_stats.get('latencyStdMsBaselineMedian')} ms"
                )
            else:
                itype, summary = "INTERMITTENT_FAILURE", (
                    f"failure rate {fr:.0%} vs baseline {gate_stats.get('failureRateBaselineMedian', 0):.0%}"
                )
            # Skor model tim AI adalah maksimum per sampel (ambang 0.59-0.75), jadi tidak dipakai untuk severity
            sev = "HIGH" if (ratio >= 3 or (not probe and model_score >= 0.75)) else "MEDIUM" if ratio >= 2 else "LOW"
            cands.append(_Candidate(itype, sev, model_score, summary))
        elif m["flag"]:
            reasons.append("MODEL_OUTLIER_LOW_IMPACT")
    else:
        model_info.setdefault("detector", "rules_only")
        reasons.append("INSUFFICIENT_BASELINE")
    features["model"] = model_info

    if not cands:
        return Detection(False, model_score, features, reasons[:20])

    best = max(cands, key=lambda c: (SEVERITY_RANK[c.severity], c.score))
    score = _clip01(max([c.score for c in cands] + ([model_score] if model_score is not None else [])))
    label = INCIDENT_LABEL.get(best.incident_type, best.incident_type)
    description = (
        f"{label} on {target.name} ({target.probe_type} {target.address}): {best.summary}. "
        + " ".join(f"Also: {c.summary}." for c in cands if c is not best)
    ).strip()
    return Detection(
        is_anomaly=True,
        anomaly_score=round(score, 4),
        features=features,
        reason_codes=reasons[:20],
        severity=best.severity,
        incident_type=best.incident_type,
        title=f"{label}: {target.name}"[:100],
        description=description[:5000],
    )
