"""MONETA - layanan skor anomali Isolation Forest (prototipe LUFlow).

Menyajikan model hasil eksperimen notebook sebagai REST endpoint.

Menjalankan:
    pip install -r requirements.txt
    uvicorn serve:app --host 0.0.0.0 --port 8000

Endpoint:
    GET  /health       -> status layanan + metadata model
    POST /predict      -> skor anomali untuk batch aliran (body JSON)
    POST /predict_csv  -> skor anomali untuk file CSV yang diunggah
"""
import os

import joblib
import numpy as np
import pandas as pd

BUNDLE_PATH = os.environ.get("MONETA_BUNDLE", "moneta_model_bundle.joblib")

bundle = joblib.load(BUNDLE_PATH)
MODEL = bundle["model"]
IMPUTER = bundle["imputer"]
FEATURE_COLS = list(bundle["feature_columns"])
THRESHOLD = float(bundle["threshold"])
RAW_REQUIRED = list(bundle["raw_input_columns_required"])
RAW_OPTIONAL = list(bundle["raw_input_columns_optional"])


def _col_or_zero(frame, name):
    if name in frame.columns:
        return frame[name].astype("float64")
    return pd.Series(0.0, index=frame.index)


def engineer_features(frame):
    # Salinan identik dari engineer_features pada notebook eksperimen.
    # Jangan diubah di sisi serving; perubahan fitur dilakukan di notebook lalu latih ulang.
    out = frame.copy()
    eps = 1e-6

    has_new_schema = "num_pkts_in" in out.columns or "num_pkts_out" in out.columns
    if has_new_schema:
        pkts_in = _col_or_zero(out, "num_pkts_in")
        pkts_out = _col_or_zero(out, "num_pkts_out")
        bytes_in = _col_or_zero(out, "bytes_in")
        bytes_out = _col_or_zero(out, "bytes_out")
        total_packets = pkts_in + pkts_out
        total_bytes = bytes_in + bytes_out
    else:
        total_packets = _col_or_zero(out, "total_fpackets") + _col_or_zero(out, "total_bpackets")
        total_bytes = _col_or_zero(out, "total_fpktl") + _col_or_zero(out, "total_bpktl")

    out["total_packets"] = total_packets.astype("float32")
    out["total_bytes"] = total_bytes.astype("float32")
    out["bytes_per_packet"] = (total_bytes / np.maximum(total_packets, eps)).astype("float32")

    if has_new_schema:
        out["pkt_in_out_ratio"] = (pkts_in / np.maximum(pkts_out, eps)).astype("float32")
        out["byte_in_out_ratio"] = (bytes_in / np.maximum(bytes_out, eps)).astype("float32")
        out["in_pkt_share"] = (pkts_in / np.maximum(total_packets, eps)).astype("float32")
        out["in_byte_share"] = (bytes_in / np.maximum(total_bytes, eps)).astype("float32")
        out["bytes_in_per_pkt"] = (bytes_in / np.maximum(pkts_in, eps)).astype("float32")
        out["bytes_out_per_pkt"] = (bytes_out / np.maximum(pkts_out, eps)).astype("float32")
    else:
        out["fwd_pkt_ratio"] = (
            _col_or_zero(out, "total_fpackets") / np.maximum(_col_or_zero(out, "total_bpackets"), eps)
        ).astype("float32")
        out["fwd_byte_ratio"] = (
            _col_or_zero(out, "total_fpktl") / np.maximum(_col_or_zero(out, "total_bpktl"), eps)
        ).astype("float32")

    if "duration" in out.columns:
        dur = out["duration"].astype("float64").clip(lower=0)
        out["bytes_per_second"] = (total_bytes / np.maximum(dur, eps)).astype("float32")
        out["pkts_per_second"] = (total_packets / np.maximum(dur, eps)).astype("float32")

    if "protocol" in out.columns:
        out["is_tcp"] = (out["protocol"] == 6).astype("float32")
        out["is_udp"] = (out["protocol"] == 17).astype("float32")
        out["is_icmp"] = (out["protocol"] == 1).astype("float32")
    if "proto" in out.columns:
        out["is_tcp"] = (out["proto"] == 6).astype("float32")
        out["is_udp"] = (out["proto"] == 17).astype("float32")
        out["is_icmp"] = (out["proto"] == 1).astype("float32")

    for pcol in ("src_port", "dest_port"):
        if pcol in out.columns:
            out[pcol + "_missing"] = out[pcol].isna().astype("float32")
            out[pcol] = out[pcol].fillna(-1.0).astype("float32")
            out[pcol + "_privileged"] = ((out[pcol] >= 0) & (out[pcol] < 1024)).astype("float32")
            out[pcol + "_ephemeral"] = (out[pcol] >= 49152).astype("float32")

    for flag in ("syn_count", "ack_count", "rst_count", "fin_count", "psh_count", "urg_count"):
        if flag in out.columns:
            out[flag + "_ratio"] = (
                out[flag].astype("float64") / np.maximum(total_packets, eps)
            ).astype("float32")

    log_targets = [
        "duration",
        "total_bytes",
        "total_fpktl",
        "total_bpktl",
        "flowbytespersec",
        "flowpktspersec",
        "bytes_in",
        "bytes_out",
        "avg_ipt",
        "bytes_per_second",
        "pkts_per_second",
    ]
    for c in log_targets:
        if c in out.columns:
            vals = out[c].astype("float64").clip(lower=0)
            out["log_" + c] = np.log1p(vals).astype("float32")

    return out


def preprocess(raw):
    # Normalisasi nama kolom + paksa numerik (konsisten dengan preprocessing notebook).
    # Kolom wajib yang hilang diisi NaN, lalu imputer menggantinya dengan median train.
    df = raw.copy()
    df.columns = [str(c).strip().lstrip("\ufeff").lower() for c in df.columns]
    missing = [c for c in RAW_REQUIRED if c not in df.columns]
    for c in RAW_REQUIRED + RAW_OPTIONAL:
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce")
        else:
            df[c] = np.nan
    return df, missing


def score_flows(raw):
    # Jalur skor lengkap: raw -> engineering -> pemilihan kolom -> imputasi -> model.
    df, missing = preprocess(raw)
    feats = engineer_features(df)
    X = feats[FEATURE_COLS].replace([np.inf, -np.inf], np.nan).astype("float32")
    Xt = IMPUTER.transform(X).astype("float32")
    scores = -MODEL.score_samples(Xt)
    flags = scores >= THRESHOLD
    return scores, flags, missing


def build_response(scores, flags, missing):
    return {
        "model": bundle.get("model_name"),
        "run_id": bundle.get("training_run_id"),
        "threshold": THRESHOLD,
        "n_flows": int(len(scores)),
        "missing_columns_filled_with_median": missing,
        "predictions": [
            {"index": i, "anomaly_score": round(float(s), 6), "is_anomaly": bool(f)}
            for i, (s, f) in enumerate(zip(scores, flags))
        ],
    }


# --- Bagian API (FastAPI) -------------------------------------------------
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel

app = FastAPI(
    title="MONETA Anomaly Scoring API",
    description=(
        "Endpoint skor anomali Isolation Forest untuk aliran jaringan "
        "(prototipe MONETA x LUFlow). Semakin besar skor semakin anomali; "
        "aliran ditandai anomali bila skor >= threshold."
    ),
    version=str(bundle.get("bundle_version", "1")),
)


class PredictRequest(BaseModel):
    """Body POST /predict: daftar objek aliran (kolom mentah skema LUFlow)."""

    flows: list


@app.get("/health")
def health():
    return {
        "status": "ok",
        "bundle_file": os.path.basename(BUNDLE_PATH),
        "training_run_id": bundle.get("training_run_id"),
        "n_features": len(FEATURE_COLS),
        "threshold": THRESHOLD,
        "versions": bundle.get("versions", {}),
    }


@app.post("/predict")
def predict(req: PredictRequest):
    if not req.flows:
        raise HTTPException(status_code=400, detail="flows kosong; kirim minimal satu objek aliran.")
    if not all(isinstance(f, dict) for f in req.flows):
        raise HTTPException(
            status_code=400,
            detail="Setiap elemen flows harus berupa objek kolom=nilai, mis. {\"avg_ipt\": 318.0, ...}.",
        )
    raw = pd.DataFrame(req.flows)
    scores, flags, missing = score_flows(raw)
    return build_response(scores, flags, missing)


@app.post("/predict_csv")
async def predict_csv(file: UploadFile = File(...)):
    try:
        raw = pd.read_csv(file.file)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"CSV tidak dapat dibaca: {exc}")
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="CSV tidak berisi baris data.")
    scores, flags, missing = score_flows(raw)
    return build_response(scores, flags, missing)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
