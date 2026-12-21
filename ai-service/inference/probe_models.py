"""Model Isolation Forest per target dari tim AI (`model/moneta_if_models/<target>.joblib`).

Tiap file berisi {"model": IsolationForest, "scaler": StandardScaler, "kolom_pakai": [fitur]} dan dilatih
pada SATU target. Inputnya satu baris per sampel probe. `build_probe_features` adalah salinan rumus
`tambah_fitur_target` di notebook; jangan diubah tanpa melatih ulang model.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from .backend import MonitoringTarget

log = logging.getLogger("moneta.probe_models")

ROLL_WINDOW = 12
EWM_SPAN = 12
EPS = 1e-6

# Kolom fase di notebook = metrik blackbox exporter per label `phase` (detik -> ms)
_PHASE_COLUMN = re.compile(r"^(http|icmp)_(\w+)_ms$")
_PHASE_METRIC = {"http": "probe_http_duration_seconds", "icmp": "probe_icmp_duration_seconds"}


def target_key(address: str) -> str:
    """Slug nama file di notebook, tanpa membedakan garis miring penutup & huruf besar."""
    return re.sub(r"^https?://", "", address.strip().lower()).replace("/", "_").rstrip("_")


def build_probe_features(df: pd.DataFrame, phase_columns: list[str]) -> pd.DataFrame:
    """`df`: hasil `clean()` (index ts; success, duration & fase dalam detik) -> fitur per sampel.

    Sampel yang tidak ada di Prometheus dibuang lebih dulu (di notebook baris itu memang tidak ada),
    begitu juga 11 sampel pemanasan rolling.
    """
    d = pd.DataFrame(index=df.index)
    d["duration_ms"] = df["duration"] * 1000.0
    d["is_down"] = df["failed"]
    for c in phase_columns:
        # Probe gagal: exporter melaporkan fase yang tidak tercapai sebagai 0
        phase = df[c] if c in df.columns else pd.Series(np.nan, index=df.index)
        d[c] = (phase * 1000.0).mask(phase.isna() & (df["failed"] == 1), 0.0)
    d = d.dropna()
    dur = d["duration_ms"]
    rolling = dur.rolling(ROLL_WINDOW, min_periods=ROLL_WINDOW)
    d["dur_roll_mean"] = rolling.mean()
    d["dur_roll_std"] = rolling.std()
    d["dur_ewm"] = dur.ewm(span=EWM_SPAN, adjust=False).mean()
    d["dur_delta"] = dur.diff()
    d["dur_ratio_roll"] = dur / np.maximum(d["dur_roll_mean"], EPS)
    d["dur_robust_z"] = (dur - d["dur_roll_mean"]) / np.maximum(d["dur_roll_std"], EPS)
    return d.replace([np.inf, -np.inf], np.nan).dropna()


@dataclass(frozen=True)
class ProbeModel:
    key: str
    model: object
    scaler: object
    columns: list[str]

    @property
    def phases(self) -> dict[str, str]:
        """{kolom fitur: label phase}, mis. {"http_tls_ms": "tls"}."""
        return {c: m.group(2) for c in self.columns if (m := _PHASE_COLUMN.match(c))}

    @property
    def phase_metric(self) -> str | None:
        kinds = {_PHASE_COLUMN.match(c).group(1) for c in self.phases}
        return _PHASE_METRIC[kinds.pop()] if kinds else None

    @property
    def threshold(self) -> float:
        # decision_function = score_samples - offset_, jadi if_score > 0  <=>  skor > -offset_
        return float(-self.model.offset_)

    def supports(self, probe_type: str) -> bool:
        if "http_tls_ms" in self.columns:
            return probe_type == "HTTPS"
        if self.phase_metric == _PHASE_METRIC["http"]:
            return probe_type in ("HTTP", "HTTPS")
        return probe_type == "ICMP"

    def score(self, df: pd.DataFrame) -> pd.DataFrame:
        """Skor 0..1 per sampel (-score_samples) dan keputusan anomali model."""
        feats = build_probe_features(df, list(self.phases))
        if feats.empty:
            return pd.DataFrame({"duration_ms": [], "score": [], "flag": []}, dtype=float)
        scores = -self.model.score_samples(self.scaler.transform(feats[self.columns].to_numpy(dtype=float)))
        return pd.DataFrame({"duration_ms": feats["duration_ms"], "score": scores,
                             "flag": scores > self.threshold}, index=feats.index)


@lru_cache(maxsize=4)
def load_probe_models(directory: Path) -> dict[str, ProbeModel]:
    """Muat semua model. File rusak dilewati (dicatat di log); target itu memakai detektor on-the-fly."""
    out: dict[str, ProbeModel] = {}
    for path in sorted(Path(directory).glob("*.joblib")):
        try:
            bundle = joblib.load(path)
            model = bundle["model"]
            model.n_jobs = 1  # target sudah diproses paralel oleh runner
            probe_model = ProbeModel(target_key(path.stem), model, bundle["scaler"], list(bundle["kolom_pakai"]))
            probe_model.phase_metric  # noqa: B018 - validasi nama kolom
        except Exception as e:
            log.error("Cannot load probe model %s: %s", path.name, e)
            continue
        out[probe_model.key] = probe_model
    log.info("Loaded %d per-target probe model(s) from %s: %s", len(out), directory, ", ".join(out) or "-")
    return out


def find_probe_model(models: dict[str, ProbeModel], target: MonitoringTarget) -> ProbeModel | None:
    model = models.get(target_key(target.address))
    return model if model and model.supports(target.probe_type) else None
