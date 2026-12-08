import json
import os
from pathlib import Path

import numpy as np

os.environ["API_KEY"] = "test-key"

from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402

GOLD = json.loads((Path(__file__).parent / "golden_samples.json").read_text())
H = {"X-API-Key": "test-key"}


def test_score_parity_with_notebook():
    with TestClient(app) as c:
        r = c.post("/v1/predict", json={"flows": [g["input"] for g in GOLD]}, headers=H)
        assert r.status_code == 200, r.text
        got = np.array([x["anomaly_score"] for x in r.json()["results"]])
    exp = np.array([g["expected_score"] for g in GOLD])
    assert np.max(np.abs(got - exp)) < 1e-6, "API feature engineering != notebook"


def test_requires_api_key():
    with TestClient(app) as c:
        assert c.post("/v1/predict", json={"flows": [GOLD[0]["input"]]}).status_code == 401


def test_rejects_invalid_input():
    bad = dict(GOLD[0]["input"], bytes_in=-1)
    with TestClient(app) as c:
        assert c.post("/v1/predict", json={"flows": [bad]}, headers=H).status_code == 422