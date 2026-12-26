"""Preprocessing time series Prometheus & feature extraction per window.

Alur:
  raw Series (per metrik)  --align_to_grid-->  DataFrame reguler (index = timestamp)
  DataFrame  --clean-->  success [0,1], latency (ms, hanya probe sukses), http_status, up
  DataFrame[window]  --extract_window_features-->  dict fitur (dikirim ke backend)
  dict fitur  --to_model_vector-->  vektor numerik untuk Isolation Forest
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .prometheus import Series

METRICS = ("success", "duration", "http_status", "up")

# Urutan fitur input model Isolation Forest
MODEL_FEATURES = [
    "failure_rate",
    "log_latency_mean",
    "log_latency_p95",
    "log_latency_max",
    "log_latency_std",
    "consecutive_failure_ratio",
    "http_error_rate",
]


def make_grid(start: float, end: float, step: int) -> np.ndarray:
    n = int(math.floor((end - start) / step + 1e-9)) + 1
    return np.round(start + np.arange(n) * step, 3)


def _merge(series: list[Series]) -> dict[float, float]:
    """Gabungkan beberapa series (mis. instance lama/baru) -> rata-rata per timestamp."""
    acc: dict[float, list[float]] = {}
    for s in series:
        for ts, v in s.points:
            acc.setdefault(round(ts, 3), []).append(v)
    return {ts: float(np.mean(vs)) for ts, vs in acc.items()}


def align_to_grid(grid: np.ndarray, raw: dict[str, list[Series]]) -> pd.DataFrame:
    df = pd.DataFrame(index=pd.Index(grid, name="ts"))
    for name in dict.fromkeys((*METRICS, *raw)):  # raw bisa berisi kolom fase tambahan
        merged = _merge(raw.get(name) or [])
        df[name] = [merged.get(ts, np.nan) for ts in grid]
    return df


def clean(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["success"] = out["success"].clip(0, 1)
    out["duration"] = out["duration"].clip(lower=0)
    # Latency hanya bermakna untuk probe yang sukses (probe gagal = waktu sampai timeout/error)
    out["latency_ms"] = np.where(out["success"] >= 0.5, out["duration"] * 1000.0, np.nan)
    out["failed"] = np.where(out["success"].isna(), np.nan, (out["success"] < 0.5).astype(float))
    return out


def _max_run(flags: np.ndarray) -> int:
    best = cur = 0
    for f in flags:
        if f == 1:
            cur += 1
            best = max(best, cur)
        elif f == 0:
            cur = 0
        # NaN (tidak ada data) tidak memutus / menambah run
    return best


def _r(x: float | None, nd: int = 4) -> float | None:
    if x is None:
        return None
    x = float(x)
    return round(x, nd) if math.isfinite(x) else None


@dataclass(frozen=True)
class WindowSpec:
    expected_points: int
    timeout_seconds: int
    is_http: bool


@dataclass(frozen=True)
class Arrays:
    """Kolom DataFrame hasil `clean()` sebagai numpy array (slicing jauh lebih cepat)."""
    ts: np.ndarray
    failed: np.ndarray
    latency_ms: np.ndarray
    up: np.ndarray
    http_status: np.ndarray

    @classmethod
    def from_frame(cls, df: pd.DataFrame) -> "Arrays":
        col = lambda c: df[c].to_numpy(dtype=float)  # noqa: E731
        return cls(df.index.to_numpy(dtype=float), col("failed"), col("latency_ms"), col("up"), col("http_status"))

    def __len__(self) -> int:
        return self.ts.size

    def slice(self, a: int, b: int) -> "Arrays":
        return Arrays(self.ts[a:b], self.failed[a:b], self.latency_ms[a:b], self.up[a:b], self.http_status[a:b])


def extract_window_features(w: Arrays, spec: WindowSpec, with_trend: bool = True) -> dict:
    failed = w.failed
    observed = failed[~np.isnan(failed)]
    samples = int(observed.size)
    lat_mask = ~np.isnan(w.latency_ms)
    lat = w.latency_ms[lat_mask]
    has_lat = lat.size > 0
    feats: dict = {
        "samples": samples,
        "expectedSamples": int(spec.expected_points),
        "coverage": _r(samples / spec.expected_points if spec.expected_points else 0.0),
        "failureRate": _r(observed.mean()) if samples else None,
        "failedProbes": int(observed.sum()) if samples else 0,
        "maxConsecutiveFailures": _max_run(failed),
        "lastProbeFailed": bool(observed[-1] == 1) if samples else None,
        "latencyMeanMs": _r(lat.mean(), 2) if has_lat else None,
        "latencyMedianMs": _r(np.median(lat), 2) if has_lat else None,
        "latencyP95Ms": _r(np.percentile(lat, 95), 2) if has_lat else None,
        "latencyMaxMs": _r(lat.max(), 2) if has_lat else None,
        "latencyStdMs": _r(lat.std(ddof=0), 2) if has_lat else None,
        "latencyTrendMsPerMin": None,
        "timeoutMs": spec.timeout_seconds * 1000,
        "exporterUpRatio": None,
        "httpErrorRate": None,
        "lastHttpStatus": None,
    }
    if with_trend and lat.size >= 3:
        ts = w.ts[lat_mask]
        if np.ptp(ts) > 0:
            slope = np.polyfit((ts - ts[0]) / 60.0, lat, 1)[0]
            feats["latencyTrendMsPerMin"] = _r(slope, 3)
    up = w.up[~np.isnan(w.up)]
    if up.size:
        feats["exporterUpRatio"] = _r(up.mean())
    if spec.is_http:
        st = w.http_status[~np.isnan(w.http_status)]
        if st.size:
            feats["httpErrorRate"] = _r((st >= 400).mean())
            feats["lastHttpStatus"] = int(st[-1])
    return feats


def to_model_vector(f: dict) -> list[float]:
    timeout_ms = float(f["timeoutMs"])

    def lat(key: str) -> float:
        v = f.get(key)
        return math.log1p(timeout_ms if v is None else max(float(v), 0.0))

    samples = max(int(f["samples"]), 1)
    std = f.get("latencyStdMs")
    return [
        float(f.get("failureRate") or 0.0),
        lat("latencyMeanMs"),
        lat("latencyP95Ms"),
        lat("latencyMaxMs"),
        math.log1p(0.0 if std is None else float(std)),
        float(f["maxConsecutiveFailures"]) / samples,
        float(f.get("httpErrorRate") or 0.0),
    ]


def sliding_windows(a: Arrays, points: int, stride: int):
    """Potong data baseline menjadi window-window sepanjang `points` titik (dari yang terbaru)."""
    for end in range(len(a), points - 1, -stride):
        yield a.slice(end - points, end)
