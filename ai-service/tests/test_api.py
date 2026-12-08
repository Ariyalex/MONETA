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

