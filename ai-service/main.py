import json
import logging
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

import joblib
from fastapi import Depends, FastAPI, Header, HTTPException

from features import build_features
from schemas import PredictRequest, PredictResponse, Result

log = logging.getLogger("moneta")
MODEL_DIR = Path(__file__).resolve().parent / "model"
MODEL_VERSION = os.getenv("MODEL_VERSION", "luflow-if-20261204-122745")


@asynccontextmanager
async def lifespan(app: FastAPI):
    model = joblib.load(MODEL_DIR / "isolation_forest_luflow.joblib")
    meta = json.loads((MODEL_DIR / "feature_columns.json").read_text(encoding="utf-8"))
    cols = meta["feature_columns"]
    if list(model.feature_names_in_) != cols:
        raise RuntimeError("feature_columns.json does not match the model")
    model.n_jobs = 1  # small batches: joblib parallelism is slower
    app.state.model = model
    app.state.cols = cols
    app.state.threshold = float(meta["threshold"])
    log.info("Model loaded: %d features, threshold=%.4f", len(cols), app.state.threshold)
    yield


app = FastAPI(title="MONETA AI Service", version="1.0.0", lifespan=lifespan)


def require_key(x_api_key: str | None = Header(default=None)):
    expected = os.getenv("API_KEY", "")
    if not expected:
        raise HTTPException(503, "API_KEY is not configured on the server")
    if not x_api_key or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(401, "Missing or invalid API key")


@app.get("/health")
def health():
    return {"status": "ok", "model_version": MODEL_VERSION}


@app.get("/v1/model-info", dependencies=[Depends(require_key)])
def model_info():
    return {
        "model_version": MODEL_VERSION,
        "threshold": app.state.threshold,
        "n_features": len(app.state.cols),
        "feature_columns": app.state.cols,
        "score_semantics": "anomaly_score = -score_samples; higher = more anomalous",
    }


@app.post("/v1/predict", response_model=PredictResponse, dependencies=[Depends(require_key)])
def predict(req: PredictRequest):
    thr = app.state.threshold if req.threshold is None else req.threshold
    try:
        X = build_features([f.model_dump() for f in req.flows], app.state.cols)
    except ValueError as e:
        raise HTTPException(422, str(e))
    scores = -app.state.model.score_samples(X)
    return PredictResponse(
        model_version=MODEL_VERSION,
        threshold=thr,
        count=len(scores),
        results=[Result(anomaly_score=float(s), is_anomaly=bool(s >= thr)) for s in scores],
    )