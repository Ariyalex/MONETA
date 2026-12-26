"""Test pipeline inference end-to-end dengan Prometheus & backend palsu (httpx.MockTransport)."""
import asyncio
import json
import re
import uuid
import zlib
from urllib.parse import parse_qs

import httpx
import numpy as np
import pytest

from inference.config import InferenceSettings
from inference.runner import InferenceRunner

WINDOW_END = 1_800_000_000.0  # kelipatan 300 detik
TOKEN = "x" * 40


def _tid(i: int) -> str:
    return str(uuid.UUID(int=i + 1, version=4))


def make_targets(n: int, probe="HTTP"):
    return [
        {"id": _tid(i), "name": f"target-{i}", "address": f"https://t{i}.example", "probeType": probe,
         "intervalSeconds": 15, "timeoutSeconds": 5}
        for i in range(n)
    ]


class FakeProm:
    """Membangkitkan time series sintetis per target. scenario[target_id] = 'normal'|'slow'|'down'|'nodata'."""

    def __init__(self, scenarios: dict[str, str], window_start: float):
        self.scenarios = scenarios
        self.window_start = window_start
        self.calls = 0

    def series(self, tid, metric, start, end, step):
        sc = self.scenarios.get(tid, "normal")
        if sc == "nodata":
            return []
        rng = np.random.default_rng(abs(hash((tid, metric))) % 2**32)
        values = []
        t = start
        while t <= end + 1e-6:
            cur = t > self.window_start
            ok = not (cur and sc == "down")
            if metric == "probe_success":
                v = 1.0 if ok else 0.0
            elif metric == "probe_duration_seconds":
                v = (0.05 + rng.normal(0, 0.004)) if not (cur and sc == "slow") else 0.6 + rng.normal(0, 0.02)
                v = 5.0 if not ok else max(v, 0.001)
            elif metric == "probe_http_status_code":
                v = 200.0 if ok else 0.0
            else:  # up
                v = 1.0
            values.append([t, str(v)])
            t += step
        return [{"metric": {"target_id": tid}, "values": values}]

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.calls += 1
        q = parse_qs(request.url.query.decode())
        query = q["query"][0]
        tid = re.search(r'target_id="([^"]+)"', query).group(1)
        metric = re.search(r"\((\w+)\{", query).group(1)
        step = float(q["step"][0].rstrip("s"))
        result = self.series(tid, metric, float(q["start"][0]), float(q["end"][0]), step)
        return httpx.Response(200, json={"status": "success", "data": {"resultType": "matrix", "result": result}})


class FakeBackend:
    def __init__(self, targets, post_responses=None):
        self.targets = targets
        self.post_responses = list(post_responses or [])
        self.posts: list[dict] = []
        self.auth: list[str] = []
        self.stored: set[str] = set()

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.auth.append(request.headers.get("authorization", ""))
        if request.method == "GET":
            return httpx.Response(200, json={"success": True, "message": "ok", "data": self.targets})
        body = json.loads(request.content)
        self.posts.append(body)
        if self.post_responses:
            r = self.post_responses.pop(0)
            if isinstance(r, Exception):
                raise r
            if callable(r):
                r = r(body)
            if r is not None:
                return r
        active = {t["id"] for t in self.targets}
        for res in body["results"]:
            if res["targetId"] not in active:
                return httpx.Response(409, json={"success": False,
                                                 "message": f"Monitoring target is inactive: {res['targetId']}"})
        dup = 0
        for res in body["results"]:
            key = f"{body['runId']}:{res['targetId']}"
            dup += key in self.stored
            self.stored.add(key)
        return httpx.Response(200, json={"success": True, "message": "ok", "data": {
            "runId": body["runId"], "summary": {"received": len(body["results"]), "duplicateDetections": dup}}})


def build(tmp_path, scenarios, targets, post_responses=None, **overrides):
    opts = dict(
        backend_url="http://backend:3000", prometheus_url="http://prometheus:9090", backend_token=TOKEN,
        baseline_seconds=3 * 3600, outbox_dir=tmp_path / "outbox", submit_max_attempts=3,
        submit_backoff_seconds=0.0,
    )
    settings = InferenceSettings(**{**opts, **overrides})
    prom = FakeProm(scenarios, WINDOW_END - settings.window_seconds)
    backend = FakeBackend(targets, post_responses)

    def handler(req: httpx.Request):
        return prom.handle(req) if req.url.host == "prometheus" else backend.handle(req)

    async def no_sleep(_):
        return None

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    runner = InferenceRunner(settings, client, clock=lambda: WINDOW_END + 20, sleep=no_sleep)
    return runner, prom, backend


def run(coro):
    return asyncio.run(coro)


def check_contract(body):
    """Mirror aiDetectionBatchSchema (backend/src/modules/internal-ai/ai-internal.schema.ts)."""
    uuid.UUID(body["runId"])
    assert 1 <= len(body["modelName"]) <= 100 and 1 <= len(body["modelVersion"]) <= 50
    assert body["evaluatedAt"].endswith("Z")
    assert body["window"]["start"] < body["window"]["end"]
    assert 1 <= len(body["results"]) <= 15
    ids = [r["targetId"] for r in body["results"]]
    assert len(ids) == len(set(ids))
    for r in body["results"]:
        assert isinstance(r["isAnomaly"], bool)
        assert r["anomalyScore"] is None or 0 <= r["anomalyScore"] <= 1
        assert isinstance(r["features"], dict) and len(r["reasonCodes"]) <= 20
        if r["isAnomaly"]:
            assert r["severity"] in {"LOW", "MEDIUM", "HIGH", "CRITICAL"}
            assert r["incidentType"] and r["anomalyScore"] is not None
            assert 1 <= len(r["title"]) <= 100 and len(r["description"]) <= 5000
        else:
            assert "severity" not in r and "incidentType" not in r
    json.dumps(body, allow_nan=False)


def test_cycle_detects_scenarios_and_sends_valid_batch(tmp_path):
    targets = make_targets(4)
    sc = {targets[0]["id"]: "normal", targets[1]["id"]: "slow", targets[2]["id"]: "down", targets[3]["id"]: "nodata"}
    runner, prom, backend = build(tmp_path, sc, targets)
    summary = run(runner.run_cycle())

    assert summary["errors"] == []
    assert len(backend.posts) == 1
    body = backend.posts[0]
    check_contract(body)
    assert body["window"] == {"start": "2027-01-15T07:55:00.000Z", "end": "2027-01-15T08:00:00.000Z"}
    assert all(a == f"Bearer {TOKEN}" for a in backend.auth)
    by_id = {r["targetId"]: r for r in body["results"]}

    normal, slow, down, nodata = (by_id[t["id"]] for t in targets)
    assert normal["isAnomaly"] is False and normal["features"]["model"]["detector"] == "isolation_forest+rules"
    assert slow["isAnomaly"] is True and slow["incidentType"] == "HIGH_LATENCY"
    assert "LATENCY_SPIKE" in slow["reasonCodes"] and "MODEL_OUTLIER" in slow["reasonCodes"]
    assert down["isAnomaly"] is True and down["incidentType"] in {"TARGET_DOWN", "HTTP_ERROR"}
    assert down["severity"] == "CRITICAL"
    assert nodata["isAnomaly"] is False and nodata["reasonCodes"] == ["NO_DATA"]


@pytest.mark.parametrize("seed", [49, 5015, 5034])
def test_large_slowdown_is_detected_when_model_score_saturates(tmp_path, monkeypatch, seed):
    # Pada seed ini baseline punya window ganjil sehingga ambang model > skor maksimum yang bisa dicapai.
    monkeypatch.setitem(globals(), "hash", lambda key: zlib.crc32(repr((seed, key)).encode()))
    targets = make_targets(1)
    runner, _, backend = build(tmp_path, {targets[0]["id"]: "slow"}, targets)
    run(runner.run_cycle())
    r = backend.posts[0]["results"][0]
    check_contract(backend.posts[0])
    assert r["features"]["model"]["modelFlag"] is False
    assert r["isAnomaly"] is True and r["incidentType"] == "HIGH_LATENCY" and r["severity"] == "HIGH"
    assert "ABOVE_BASELINE_RANGE" in r["reasonCodes"] and "MODEL_OUTLIER" not in r["reasonCodes"]


def test_cold_start_uses_rules_only(tmp_path):
    targets = make_targets(1)
    runner, _, backend = build(tmp_path, {targets[0]["id"]: "down"}, targets, baseline_seconds=600)
    run(runner.run_cycle())
    r = backend.posts[0]["results"][0]
    assert r["features"]["model"]["detector"] == "rules_only"
    assert "INSUFFICIENT_BASELINE" in r["reasonCodes"] and r["isAnomaly"] is True


def test_more_than_15_targets_split_into_batches_with_same_run_id(tmp_path):
    targets = make_targets(32)
    runner, _, backend = build(tmp_path, {}, targets, baseline_seconds=1800)
    summary = run(runner.run_cycle())
    assert [len(p["results"]) for p in backend.posts] == [15, 15, 2]
    assert len({p["runId"] for p in backend.posts}) == 1
    assert len({p["evaluatedAt"] for p in backend.posts}) == 1
    assert [b["status"] for b in summary["batches"]] == ["sent"] * 3
    for p in backend.posts:
        check_contract(p)


def test_transient_failure_retries_with_identical_payload(tmp_path):
    targets = make_targets(2)
    responses = [httpx.ConnectError("boom"), httpx.Response(503, json={"success": False, "message": "busy"})]
    runner, _, backend = build(tmp_path, {}, targets, post_responses=responses, baseline_seconds=1800)
    summary = run(runner.run_cycle())
    assert len(backend.posts) == 3
    assert backend.posts[0] == backend.posts[1] == backend.posts[2]
    assert summary["batches"][0]["status"] == "sent" and summary["batches"][0]["attempts"] == 3


def test_failed_batch_goes_to_outbox_and_is_resent_unchanged(tmp_path):
    targets = make_targets(2)
    fail = httpx.Response(500, json={"success": False, "message": "db down"})
    runner, _, backend = build(tmp_path, {}, targets, post_responses=[fail, fail, fail], baseline_seconds=1800)
    s1 = run(runner.run_cycle())
    assert s1["batches"][0]["status"] == "queued"
    assert len(runner.outbox.pending()) == 1
    first = backend.posts[0]

    # cycle berikutnya: outbox dikirim ulang dulu (payload & runId identik), lalu run baru
    s2 = run(runner.run_cycle())
    assert s2["outbox"][0]["status"] == "sent"
    assert backend.posts[3] == first
    assert backend.posts[4]["runId"] != first["runId"]
    assert runner.outbox.pending() == []


def test_unauthorized_is_queued_not_dropped(tmp_path):
    targets = make_targets(1)
    resp = httpx.Response(401, json={"success": False, "message": "Invalid AI service credentials"})
    runner, _, backend = build(tmp_path, {}, targets, post_responses=[resp], baseline_seconds=1800)
    s = run(runner.run_cycle())
    assert s["batches"][0]["status"] == "queued" and len(backend.posts) == 1


def test_inactive_target_is_pruned_and_rest_resent_with_same_run_id(tmp_path):
    targets = make_targets(3)
    runner, _, backend = build(tmp_path, {}, targets, baseline_seconds=1800)

    deactivated = targets[1]["id"]

    def deactivate(_body):
        backend.targets = [t for t in backend.targets if t["id"] != deactivated]
        return None  # lanjut ke logika normal -> 409

    backend.post_responses = [deactivate]
    s = run(runner.run_cycle())
    assert s["batches"][0]["status"] == "sent" and s["batches"][0]["dropped"] == [deactivated]
    assert backend.posts[0]["runId"] == backend.posts[1]["runId"]
    assert [r["targetId"] for r in backend.posts[1]["results"]] == [targets[0]["id"], targets[2]["id"]]


def test_invalid_payload_goes_to_dead_letter(tmp_path):
    targets = make_targets(1)
    bad = httpx.Response(400, json={"success": False, "message": "Invalid detection result payload",
                                    "errors": [{"path": "results.0.severity", "message": "x"}]})
    runner, _, backend = build(tmp_path, {}, targets, post_responses=[bad], baseline_seconds=1800)
    s = run(runner.run_cycle())
    assert s["batches"][0]["status"] == "invalid" and len(backend.posts) == 1
    assert len(list((tmp_path / "outbox" / "dead").glob("*.json"))) == 1


def test_prometheus_error_skips_only_that_target(tmp_path):
    targets = make_targets(2)
    runner, prom, backend = build(tmp_path, {}, targets, baseline_seconds=1800)
    orig = prom.handle

    def flaky(req):
        if targets[0]["id"] in req.url.query.decode():
            return httpx.Response(503, json={"status": "error", "error": "unavailable"})
        return orig(req)

    prom.handle = flaky
    s = run(runner.run_cycle())
    assert [e["targetId"] for e in s["errors"]] == [targets[0]["id"]]
    assert [r["targetId"] for r in backend.posts[0]["results"]] == [targets[1]["id"]]


def test_no_active_targets_sends_nothing(tmp_path):
    runner, _, backend = build(tmp_path, {}, [])
    s = run(runner.run_cycle())
    assert backend.posts == [] and s["batches"] == [] and s["errors"] == []


@pytest.mark.parametrize("now,expected", [(WINDOW_END + 20, WINDOW_END), (WINDOW_END + 10, WINDOW_END - 300)])
def test_window_alignment(tmp_path, now, expected):
    runner, _, _ = build(tmp_path, {}, [])
    assert runner.aligned_window_end(now) == expected
