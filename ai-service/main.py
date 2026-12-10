"""MONETA AI Service (stack compose): pipeline anomaly detection monitoring.

Model LUFlow (/predict) ada di repo Hugging Face Space terpisah (Thoru213/Moneta-AI-Service).
"""
import asyncio
import logging
import os
import secrets
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException

from inference import InferenceRunner, InferenceSettings

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("moneta")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = InferenceSettings.from_env()
    app.state.inference_settings = settings
    app.state.runner = None
    task = None
    if not settings.enabled:
        log.info("Inference pipeline disabled (INFERENCE_ENABLED=false)")
    elif settings.missing():
        log.warning("Inference pipeline not started, missing env: %s", ", ".join(settings.missing()))
    else:
        app.state.runner = InferenceRunner(settings)
        task = asyncio.create_task(app.state.runner.run_forever(), name="inference-scheduler")
    try:
        yield
    finally:
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
        if app.state.runner:
            await app.state.runner.aclose()


app = FastAPI(title="MONETA AI Service", version="1.1.0", lifespan=lifespan)


def require_key(x_api_key: str | None = Header(default=None)):
    expected = os.getenv("API_KEY", "")
    if not expected:
        raise HTTPException(503, "API_KEY is not configured on the server")
    if not x_api_key or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(401, "Missing or invalid API key")


def require_runner() -> InferenceRunner:
    runner = getattr(app.state, "runner", None)
    if runner is None:
        s = app.state.inference_settings
        reason = "disabled" if not s.enabled else f"missing env: {', '.join(s.missing())}"
        raise HTTPException(503, f"Inference pipeline is not running ({reason})")
    return runner


@app.get("/health")
def health():
    return {"status": "ok", "inference_pipeline": "running" if app.state.runner else "stopped"}


@app.get("/v1/inference/status", dependencies=[Depends(require_key)])
def inference_status():
    runner = require_runner()
    s = runner.s
    return {
        "running": runner.busy,
        "config": {
            "intervalSeconds": s.interval_seconds,
            "windowSeconds": s.window_seconds,
            "baselineSeconds": s.baseline_seconds,
            "modelName": s.model_name,
            "modelVersion": s.model_version,
            "batchSize": s.batch_size,
        },
        "pendingOutbox": len(runner.outbox.pending()),
        "lastRun": runner.last_run,
        "history": list(runner.history),
    }


@app.post("/v1/inference/run", dependencies=[Depends(require_key)])
async def inference_run():
    """Jalankan satu inference cycle sekarang (window terakhir yang sudah lengkap)."""
    runner = require_runner()
    if runner.busy:
        raise HTTPException(409, "An inference cycle is already running")
    return await runner.run_cycle()
