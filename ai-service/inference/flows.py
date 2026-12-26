"""Skor model LUFlow (serve.py) -> satu batch POST /api/internal/ai/detection-results.

Satu request /predict dengan `targetId` = satu inference run (runId baru) berisi satu result untuk
target itu: anomali bila minimal satu flow skornya >= threshold bundle.
"""
from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from .runner import iso

FLOW_INCIDENT_TYPE = "NETWORK_FLOW_ANOMALY"
TOP_FLOWS = 10


def _epoch_seconds(values: pd.Series) -> np.ndarray:
    v = pd.to_numeric(values, errors="coerce").to_numpy(dtype="float64")
    v = v[np.isfinite(v) & (v > 0)]
    if not len(v):
        return v
    # LUFlow memakai mikrodetik; terima juga s/ms/ns dari besarnya angka.
    m = np.median(v)
    return v / (1e9 if m > 1e17 else 1e6 if m > 1e14 else 1e3 if m > 1e11 else 1.0)


def flow_window(raw: pd.DataFrame, now: float, default_seconds: int) -> tuple[float, float]:
    """Window = min(time_start)..max(time_end) bila ada; selain itu `default_seconds` terakhir."""
    cols = {str(c).strip().lower(): c for c in raw.columns}
    starts = _epoch_seconds(raw[cols["time_start"]]) if "time_start" in cols else np.array([])
    ends = _epoch_seconds(raw[cols["time_end"]]) if "time_end" in cols else np.array([])
    if len(starts) or len(ends):
        start = float(np.min(starts if len(starts) else ends))
        end = float(np.max(ends if len(ends) else starts))
        return start, max(end, start + 0.001)  # backend mewajibkan start < end
    return now - default_seconds, now


def _severity(ratio: float) -> str:
    return "HIGH" if ratio >= 0.5 else "MEDIUM" if ratio >= 0.2 else "LOW"


def build_flow_batch(
    *,
    run_id: str,
    target_id: str,
    scores: np.ndarray,
    flags: np.ndarray,
    missing: list[str],
    threshold: float,
    model_name: str,
    model_version: str,
    evaluated_at: float,
    window: tuple[float, float],
) -> dict[str, Any]:
    scores = np.asarray(scores, dtype="float64")
    flags = np.asarray(flags, dtype=bool)
    n, k = int(len(scores)), int(flags.sum())
    max_score = float(np.max(scores))
    ratio = k / n
    top = np.argsort(-scores)[:TOP_FLOWS]
    result: dict[str, Any] = {
        "targetId": target_id,
        "isAnomaly": k > 0,
        "anomalyScore": round(min(max(max_score, 0.0), 1.0), 6),
        "features": {
            "model": {"detector": "isolation_forest_luflow", "name": model_name, "version": model_version,
                      "threshold": threshold},
            "nFlows": n,
            "anomalousFlows": k,
            "anomalyRatio": round(ratio, 4),
            "maxScore": round(max_score, 6),
            "meanScore": round(float(np.mean(scores)), 6),
            "missingColumnsFilledWithMedian": list(missing),
            "topFlows": [{"index": int(i), "anomalyScore": round(float(scores[i]), 6), "isAnomaly": bool(flags[i])}
                         for i in top],
        },
        "reasonCodes": (["FLOW_ANOMALY"] if k else []) + (["MISSING_COLUMNS_IMPUTED"] if missing else []),
    }
    if k:
        note = f" Missing columns filled with training median: {', '.join(missing)}." if missing else ""
        result.update(
            severity=_severity(ratio),
            incidentType=FLOW_INCIDENT_TYPE,
            title=f"Network flow anomaly ({k}/{n} flows)"[:100],
            description=(f"Isolation Forest LUFlow (run {model_version}) flagged {k} of {n} flows "
                         f"(score >= threshold {threshold:.3f}); max score {max_score:.3f}.{note}")[:5000],
        )
    if not all(math.isfinite(x) for x in (max_score, result["features"]["meanScore"])):
        raise ValueError("model returned non-finite scores")
    return {
        "runId": run_id,
        "modelName": model_name[:100],
        "modelVersion": model_version[:50],
        "evaluatedAt": iso(evaluated_at),
        "window": {"start": iso(window[0]), "end": iso(window[1])},
        "results": [result],
    }
