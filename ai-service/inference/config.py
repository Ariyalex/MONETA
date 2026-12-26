"""Konfigurasi pipeline inference (dibaca dari environment variable)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent


def _int(name: str, default: int, minimum: int = 1) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    value = int(raw)
    if value < minimum:
        raise ValueError(f"{name} must be >= {minimum}")
    return value


def _float(name: str, default: float, minimum: float = 0.0) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    value = float(raw)
    if value < minimum:
        raise ValueError(f"{name} must be >= {minimum}")
    return value


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class InferenceSettings:
    backend_url: str = ""
    prometheus_url: str = ""
    # Bearer token untuk /api/internal/ai/* (harus sama dengan AI_SERVICE_TOKEN di backend)
    backend_token: str = field(default="", repr=False)

    enabled: bool = True
    # Inference dijalankan setiap `interval_seconds`, window = [end - window_seconds, end]
    interval_seconds: int = 300
    window_seconds: int = 300
    # Data historis sebelum window yang dipakai sebagai baseline "normal" per target
    baseline_seconds: int = 6 * 3600
    # Jeda setelah batas window agar Prometheus sempat men-scrape sample terakhir
    evaluation_delay_seconds: int = 15
    # Step minimum query_range (detik); step aktual = max(ini, intervalSeconds target)
    min_step_seconds: int = 15
    # Jumlah target yang diproses paralel
    concurrency: int = 4

    # Kirim hasil
    batch_size: int = 15  # backend menerima maks. 15 result per request
    submit_max_attempts: int = 5
    submit_backoff_seconds: float = 2.0
    submit_backoff_max_seconds: float = 60.0
    http_timeout_seconds: float = 10.0
    outbox_dir: Path = APP_DIR / "data" / "outbox"
    outbox_max_age_seconds: int = 24 * 3600

    # Identitas model yang dikirim ke backend
    model_name: str = "moneta-probe-anomaly-detector"
    model_version: str = "probe-if-2.0.0"
    # Model per target dari tim AI; target tanpa model memakai Isolation Forest on-the-fly
    probe_models_dir: Path = APP_DIR / "model" / "moneta_if_models"

    # Detector
    min_baseline_windows: int = 12
    if_n_estimators: int = 100
    if_min_score_threshold: float = 0.6
    random_state: int = 42

    @classmethod
    def from_env(cls) -> "InferenceSettings":
        token = os.getenv("AI_SERVICE_TOKEN") or os.getenv("API_KEY") or ""
        return cls(
            backend_url=os.getenv("BACKEND_URL", "").rstrip("/"),
            prometheus_url=os.getenv("PROMETHEUS_URL", "").rstrip("/"),
            backend_token=token,
            enabled=_bool("INFERENCE_ENABLED", True),
            interval_seconds=_int("INFERENCE_INTERVAL_SECONDS", 300, 30),
            window_seconds=_int("DETECTION_WINDOW_SECONDS", 300, 60),
            baseline_seconds=_int("BASELINE_SECONDS", 6 * 3600, 600),
            evaluation_delay_seconds=_int("EVALUATION_DELAY_SECONDS", 15, 0),
            min_step_seconds=_int("PROMETHEUS_MIN_STEP_SECONDS", 15, 1),
            concurrency=_int("INFERENCE_CONCURRENCY", 4, 1),
            batch_size=min(_int("SUBMIT_BATCH_SIZE", 15, 1), 15),
            submit_max_attempts=_int("SUBMIT_MAX_ATTEMPTS", 5, 1),
            submit_backoff_seconds=_float("SUBMIT_BACKOFF_SECONDS", 2.0),
            submit_backoff_max_seconds=_float("SUBMIT_BACKOFF_MAX_SECONDS", 60.0),
            http_timeout_seconds=_float("HTTP_TIMEOUT_SECONDS", 10.0, 0.1),
            outbox_dir=Path(os.getenv("OUTBOX_DIR") or APP_DIR / "data" / "outbox"),
            outbox_max_age_seconds=_int("OUTBOX_MAX_AGE_SECONDS", 24 * 3600, 60),
            model_name=os.getenv("PROBE_MODEL_NAME", "moneta-probe-anomaly-detector"),
            model_version=os.getenv("PROBE_MODEL_VERSION", "probe-if-2.0.0"),
            probe_models_dir=Path(os.getenv("PROBE_MODELS_DIR") or APP_DIR / "model" / "moneta_if_models"),
            min_baseline_windows=_int("MIN_BASELINE_WINDOWS", 12, 2),
            if_min_score_threshold=_float("IF_MIN_SCORE_THRESHOLD", 0.6),
        )

    def missing(self) -> list[str]:
        """Env wajib yang belum diisi (pipeline tidak dijalankan bila ada)."""
        out = []
        if not self.backend_url:
            out.append("BACKEND_URL")
        if not self.prometheus_url:
            out.append("PROMETHEUS_URL")
        if not self.backend_token:
            out.append("AI_SERVICE_TOKEN")
        return out
