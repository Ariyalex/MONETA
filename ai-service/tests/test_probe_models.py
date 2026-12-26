"""Model per target dari tim AI: kesamaan skor dengan notebook & alur lengkap di pipeline."""
import re
from pathlib import Path
from urllib.parse import parse_qs

import httpx
import numpy as np
import pandas as pd
import pytest

from inference.backend import MonitoringTarget
from inference.config import InferenceSettings
from inference.probe_models import find_probe_model, load_probe_models, target_key
from test_inference import WINDOW_END, build, check_contract, make_targets, run

FIXTURE = Path(__file__).parent / "fixtures" / "probe_model_parity.csv"  # potongan moneta_if_hasil_prediksi.csv
MODELS = load_probe_models(InferenceSettings().probe_models_dir)
KALISA = "https://kalisa.uinsk.org/"


def target(address, probe):
    return MonitoringTarget(id="t", name="t", address=address, probe_type=probe, interval_seconds=15,
                            timeout_seconds=5)


@pytest.mark.parametrize("instance,g", list(pd.read_csv(FIXTURE).groupby("instance")))
def test_scores_match_notebook(instance, g):
    model = MODELS[target_key(instance)]
    df = pd.DataFrame({"duration": g["duration_ms"].to_numpy() / 1000,
                       "failed": 1.0 - g["probe_success"].to_numpy(),
                       **{c: g[c].to_numpy() / 1000 for c in model.phases}}, index=g["timestamp"].to_numpy())
    scored = model.score(df)
    assert len(scored) == len(g) - 11  # hanya pemanasan rolling yang dibuang
    # EWM dimulai dari awal potongan, bukan awal dataset: bandingkan setelah pengaruhnya hilang
    got, want = scored.iloc[109:], g.iloc[120:]
    np.testing.assert_allclose(got["score"] - model.threshold, want["if_score"], atol=1e-6)
    assert (got["flag"].to_numpy() == want["if_anomaly"].to_numpy()).all() and want["if_anomaly"].any()


@pytest.mark.parametrize("address,probe,key", [
    ("https://google.com", "HTTPS", "google.com"),
    ("https://Google.com/", "HTTPS", "google.com"),
    (KALISA, "HTTPS", "kalisa.uinsk.org"),
    ("8.8.8.8", "ICMP", "8.8.8.8"),
    ("http://google.com", "HTTP", None),       # tanpa fase TLS
    ("https://www.google.com", "HTTPS", None),  # host lain, bukan yang dilatih
    ("1.1.1.1", "TCP", None),
])
def test_model_selection(address, probe, key):
    model = find_probe_model(MODELS, target(address, probe))
    assert (model.key if model else None) == key


def test_corrupt_model_file_is_skipped(tmp_path):
    (tmp_path / "rusak.joblib").write_bytes(b"bukan joblib")
    assert load_probe_models(tmp_path) == {}


def cycle(tmp_path, scenario, *, address=KALISA, shift=1.0, **overrides):
    """Satu cycle untuk satu target dengan data sintetis di sekitar rata-rata data latih model."""
    t = dict(make_targets(1, "HTTPS")[0], address=address)
    runner, prom, backend = build(tmp_path, {}, [t], **overrides)
    model = MODELS["kalisa.uinsk.org"]
    mean = dict(zip(model.columns, model.scaler.mean_))
    queries = []

    def handle(request):
        q = parse_qs(request.url.query.decode())
        query, step = q["query"][0], float(q["step"][0].rstrip("s"))
        queries.append(query)
        ts = np.arange(float(q["start"][0]), float(q["end"][0]) + 1e-6, step)
        cur = ts > prom.window_start
        noise = np.random.default_rng(7).normal(1, 0.03, len(ts))  # sama untuk durasi & fase
        factor = shift * noise * np.where(cur & (scenario == "slow"), 4.0, 1.0)
        down = cur & (scenario == "down")
        metric = re.search(r"\((\w+)\{", query).group(1)

        def series(values, **labels):
            return {"metric": labels, "values": [[a, str(b)] for a, b in zip(ts, values)]}

        if metric == "probe_http_duration_seconds":
            result = [series(np.where(down, 0, mean[c] / 1000 * factor), phase=p) for c, p in model.phases.items()]
        elif metric == "probe_duration_seconds":
            result = [series(np.where(down, 5.0, sum(mean[c] for c in model.phases) / 1000 * factor))]
        elif metric == "probe_http_status_code":
            result = [series(np.where(down, 0, 200))]
        else:
            result = [series(np.where(down & (metric == "probe_success"), 0, 1))]
        return httpx.Response(200, json={"status": "success", "data": {"resultType": "matrix", "result": result}})

    prom.handle = handle
    summary = run(runner.run_cycle(WINDOW_END))
    assert summary["errors"] == []
    check_contract(backend.posts[0])
    return backend.posts[0]["results"][0], queries


def test_normal_window(tmp_path):
    r, queries = cycle(tmp_path, "normal")
    m = r["features"]["model"]
    assert r["isAnomaly"] is False and "MODEL_DRIFT" not in r["reasonCodes"]
    assert m["detector"] == "pretrained_isolation_forest+rules" and m["probeModel"] == "kalisa.uinsk.org"
    assert m["scoredSamples"] == 20 and r["anomalyScore"] == m["ifScore"]
    assert sum("probe_http_duration_seconds" in q for q in queries) == 1


def test_slow_window(tmp_path):
    r, _ = cycle(tmp_path, "slow")
    assert r["isAnomaly"] is True and r["incidentType"] == "HIGH_LATENCY"
    assert {"LATENCY_SPIKE", "MODEL_OUTLIER"} <= set(r["reasonCodes"])
    m = r["features"]["model"]
    assert m["flaggedSamples"] > 0 and m["topFlagged"][0]["score"] > m["threshold"]


def test_down_window(tmp_path):
    r, _ = cycle(tmp_path, "down")
    assert r["isAnomaly"] is True and r["severity"] == "CRITICAL"
    assert r["features"]["model"]["flaggedSamples"] > 0


def test_model_scores_during_cold_start_without_opening_latency_incident(tmp_path):
    r, _ = cycle(tmp_path, "slow", baseline_seconds=600)
    assert r["features"]["model"]["scoredSamples"] == 20 and r["anomalyScore"] is not None
    assert r["isAnomaly"] is False and "INSUFFICIENT_BASELINE" in r["reasonCodes"]


def test_drift_is_reported_when_network_differs_from_training_data(tmp_path):
    r, _ = cycle(tmp_path, "normal", shift=6.0)
    assert r["isAnomaly"] is False and "MODEL_DRIFT" in r["reasonCodes"]


def test_target_without_model_uses_on_the_fly_detector(tmp_path):
    r, queries = cycle(tmp_path, "slow", address="https://www.google.com/")
    assert r["features"]["model"]["detector"] == "isolation_forest+rules"
    assert r["isAnomaly"] is True and not any("phase" in q for q in queries)
