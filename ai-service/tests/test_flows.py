"""Skor model LUFlow -> payload detection-results (kontrak backend) dan pengirimannya."""
import uuid

import numpy as np
import pandas as pd

from inference.flows import FLOW_INCIDENT_TYPE, build_flow_batch, flow_window
from test_inference import WINDOW_END, build, check_contract, make_targets, run

TARGET = str(uuid.UUID(int=7, version=4))


def batch(scores, flags, missing=()):
    return build_flow_batch(
        run_id=str(uuid.uuid4()), target_id=TARGET, scores=np.array(scores), flags=np.array(flags),
        missing=list(missing), threshold=0.427, model_name="isolation_forest_luflow",
        model_version="20261206-172429", evaluated_at=WINDOW_END, window=(WINDOW_END - 300, WINDOW_END),
    )


def test_anomalous_flows_become_one_incident_result():
    body = batch([0.30, 0.55, 0.61], [False, True, True], missing=["entropy"])
    check_contract(body)
    (r,) = body["results"]
    assert r["targetId"] == TARGET and r["isAnomaly"] is True
    assert r["severity"] == "HIGH" and r["incidentType"] == FLOW_INCIDENT_TYPE  # 2/3 flow anomali
    assert r["anomalyScore"] == 0.61 and r["features"]["anomalousFlows"] == 2
    assert r["reasonCodes"] == ["FLOW_ANOMALY", "MISSING_COLUMNS_IMPUTED"]
    assert r["features"]["topFlows"][0] == {"index": 2, "anomalyScore": 0.61, "isAnomaly": True}


def test_normal_flows_are_reported_without_incident_fields():
    body = batch([0.30, 0.35], [False, False])
    check_contract(body)
    r = body["results"][0]
    assert r["isAnomaly"] is False and r["reasonCodes"] == [] and "severity" not in r


def test_window_from_luflow_microsecond_times_and_fallback():
    raw = pd.DataFrame({"time_start": [1592580569220448, 1592580570000000],
                        "time_end": [1592580571470105, 1592580572000000]})
    assert flow_window(raw, now=WINDOW_END, default_seconds=300) == (1592580569.220448, 1592580572.0)
    assert flow_window(pd.DataFrame({"avg_ipt": [1.0]}), now=WINDOW_END, default_seconds=300) == (
        WINDOW_END - 300, WINDOW_END)


def test_flow_batch_is_delivered_unchanged(tmp_path):
    targets = make_targets(1)
    runner, _, backend = build(tmp_path, {}, targets)
    body = batch([0.7], [True])
    body["results"][0]["targetId"] = targets[0]["id"]
    res = run(runner._deliver(body, 0))
    assert res["status"] == "sent" and backend.posts == [body]
