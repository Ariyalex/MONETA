"""MONETA AI Service (container `ai-service` di docker compose).

1. Pipeline monitoring: tiap 5 menit menilai target aktif dari Prometheus lalu mengirim hasilnya ke backend.
   Target yang punya model dari tim AI (`model/moneta_if_models/`) dinilai dengan model itu.
2. Model LUFlow (bundle dari pembuat model, `serve.py` tidak diubah): POST /predict dan /predict_csv.
   Bila request menyertakan `targetId`, skornya juga dikirim ke backend sebagai hasil deteksi target itu.
"""
import asyncio
import logging
import os
import secrets
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel

from inference import InferenceRunner, InferenceSettings
from inference.flows import build_flow_batch, flow_window

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("moneta")

os.environ.setdefault("MONETA_BUNDLE", str(Path(__file__).resolve().parent / "model" / "moneta_model_bundle.joblib"))
try:
    import serve as luflow  # memuat bundle saat import
except FileNotFoundError as e:  # pipeline monitoring tetap jalan tanpa model
    luflow = None
    log.error("LUFlow model not loaded (%s); /predict returns 503", e)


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


app = FastAPI(title="MONETA AI Service", version="1.3.0", lifespan=lifespan)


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


def require_model():
    if luflow is None:
        raise HTTPException(503, "LUFlow model bundle is not loaded (model/moneta_model_bundle.joblib)")
    return luflow


@app.get("/health")
def health():
    return {
        "status": "ok",
        "inference_pipeline": "running" if app.state.runner else "stopped",
        "probe_models": len(app.state.runner.probe_models) if app.state.runner else 0,
        "luflow_model": {"loaded": luflow is not None,
                         "run_id": luflow.bundle.get("training_run_id") if luflow else None},
    }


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
        "probeModels": [
            {"target": m.key, "threshold": round(m.threshold, 4), "features": m.columns}
            for m in runner.probe_models.values()
        ],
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


# --- Model LUFlow -----------------------------------------------------------
class PredictRequest(BaseModel):
    """Body POST /predict: sama dengan serve.py + `targetId` opsional (UUID monitoring target)."""

    flows: list
    targetId: uuid.UUID | None = None


async def _score(raw: pd.DataFrame, target_id: uuid.UUID | None) -> dict[str, Any]:
    model = require_model()
    runner = require_runner() if target_id else None  # cek sebelum scoring: tanpa pipeline tidak bisa kirim
    scores, flags, missing = await asyncio.to_thread(model.score_flows, raw)
    body = model.build_response(scores, flags, missing)
    if runner is None:
        return body
    run_id = str(uuid.uuid4())
    now = runner.clock()
    payload = build_flow_batch(
        run_id=run_id, target_id=str(target_id), scores=scores, flags=flags, missing=missing,
        threshold=model.THRESHOLD, model_name=str(model.bundle.get("model_name")),
        model_version=str(model.bundle.get("training_run_id")), evaluated_at=now,
        window=flow_window(raw, now, runner.s.window_seconds),
    )
    # Gagal kirim -> outbox, dikirim ulang scheduler dengan runId & payload identik.
    res = await runner._deliver(payload, 0, attempts=min(2, runner.s.submit_max_attempts))
    body["backend"] = {"runId": run_id, **res}
    return body


@app.post("/predict", dependencies=[Depends(require_key)])
async def predict(req: PredictRequest):
    if not req.flows:
        raise HTTPException(400, "flows kosong; kirim minimal satu objek aliran.")
    if not all(isinstance(f, dict) for f in req.flows):
        raise HTTPException(400, 'Setiap elemen flows harus berupa objek kolom=nilai, mis. {"avg_ipt": 318.0, ...}.')
    return await _score(pd.DataFrame(req.flows), req.targetId)


@app.post("/predict_csv", dependencies=[Depends(require_key)])
async def predict_csv(file: UploadFile = File(...), targetId: uuid.UUID | None = Form(default=None)):
    try:
        raw = pd.read_csv(file.file)
    except Exception as exc:
        raise HTTPException(400, f"CSV tidak dapat dibaca: {exc}")
    if len(raw) == 0:
        raise HTTPException(400, "CSV tidak berisi baris data.")
    return await _score(raw, targetId)
