"""Smoke test FastAPI app: scheduler start/stop & endpoint inference."""
import time

import pytest
from fastapi.testclient import TestClient

H = {"X-API-Key": "test-key"}


@pytest.fixture()
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("API_KEY", "test-key")
    monkeypatch.setenv("INFERENCE_ENABLED", "true")
    monkeypatch.setenv("AI_SERVICE_TOKEN", "t" * 40)
    monkeypatch.setenv("BACKEND_URL", "http://127.0.0.1:9")      # port tertutup -> connection refused
    monkeypatch.setenv("PROMETHEUS_URL", "http://127.0.0.1:9")
    monkeypatch.setenv("SUBMIT_BACKOFF_SECONDS", "0")
    monkeypatch.setenv("HTTP_TIMEOUT_SECONDS", "1")
    monkeypatch.setenv("OUTBOX_DIR", str(tmp_path / "outbox"))
    from main import app
    with TestClient(app) as c:
        yield c


def test_health_reports_pipeline(client):
    body = client.get("/health").json()
    assert body["status"] == "ok" and body["inference_pipeline"] == "running"
    assert body["probe_models"] == 4


def test_status_requires_key(client):
    assert client.get("/v1/inference/status").status_code == 401


def test_manual_run_survives_unreachable_backend(client):
    # tunggu cycle pertama dari scheduler agar tidak bentrok (409)
    for _ in range(50):
        st = client.get("/v1/inference/status", headers=H).json()
        if st["lastRun"] and not st["running"]:
            break
        time.sleep(0.1)
    r = client.post("/v1/inference/run", headers=H)
    assert r.status_code in (200, 409)
    if r.status_code == 200:
        assert r.json()["errors"][0]["type"] == "backend"
    st = client.get("/v1/inference/status", headers=H).json()
    assert st["config"]["windowSeconds"] == 300 and st["pendingOutbox"] == 0


def test_pipeline_disabled_returns_503(monkeypatch):
    monkeypatch.setenv("API_KEY", "test-key")
    monkeypatch.setenv("INFERENCE_ENABLED", "false")
    from main import app
    with TestClient(app) as c:
        assert c.get("/health").json()["inference_pipeline"] == "stopped"
        assert c.post("/v1/inference/run", headers=H).status_code == 503



# --- Model LUFlow (/predict) -------------------------------------------------
# contoh flow dari README_ENDPOINT.md pembuat model
FLOW = {"avg_ipt": 318.0, "bytes_in": 270, "bytes_out": 192, "dest_port": 445, "duration": 2.249657,
        "entropy": 4.580617, "num_pkts_in": 7, "num_pkts_out": 9, "proto": 6, "src_port": 7165,
        "time_end": 1592580571470105, "time_start": 1592580569220448, "total_entropy": 2116.2454}
TARGET = "8d0386ca-b58b-432a-b3e5-dfb35f8130f5"


def test_health_reports_model(client):
    assert client.get("/health").json()["luflow_model"]["loaded"] is True


def test_predict_requires_key(client):
    assert client.post("/predict", json={"flows": [FLOW]}).status_code == 401


def test_predict_without_target_only_scores(client):
    r = client.post("/predict", json={"flows": [FLOW, FLOW]}, headers=H)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["n_flows"] == 2 and "backend" not in body
    p = body["predictions"][0]
    assert p["anomaly_score"] > 0 and p["is_anomaly"] == (p["anomaly_score"] >= body["threshold"])
    assert client.post("/predict", json={"flows": []}, headers=H).status_code == 400


def test_predict_with_target_is_sent_to_backend_or_queued(client, tmp_path):
    # backend tidak terjangkau -> batch disimpan di outbox (dikirim ulang scheduler, runId sama)
    r = client.post("/predict", json={"flows": [FLOW], "targetId": TARGET}, headers=H)
    assert r.status_code == 200, r.text
    sent = r.json()["backend"]
    assert sent["status"] == "queued" and (tmp_path / "outbox" / f"{sent['runId']}-000.json").exists()

    csv = ",".join(FLOW) + "\n" + ",".join(str(v) for v in FLOW.values()) + "\n"
    r = client.post("/predict_csv", files={"file": ("flows.csv", csv, "text/csv")}, data={"targetId": TARGET},
                    headers=H)
    assert r.status_code == 200 and r.json()["backend"]["status"] == "queued"
    assert client.post("/predict", json={"flows": [FLOW], "targetId": "bukan-uuid"}, headers=H).status_code == 422


def test_predict_with_target_needs_pipeline(monkeypatch):
    monkeypatch.setenv("API_KEY", "test-key")
    monkeypatch.setenv("INFERENCE_ENABLED", "false")
    from main import app
    with TestClient(app) as c:
        assert c.post("/predict", json={"flows": [FLOW]}, headers=H).status_code == 200
        assert c.post("/predict", json={"flows": [FLOW], "targetId": TARGET}, headers=H).status_code == 503
