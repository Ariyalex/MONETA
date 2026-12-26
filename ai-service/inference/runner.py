"""Orkestrasi satu inference cycle + scheduler periodik.

Satu cycle:
  0. kirim ulang batch tertunda di outbox (payload & runId identik)
  1. GET target aktif dari backend
  2. per target: query_range Prometheus (baseline + window) by target_id, plus durasi per fase bila
     target punya model dari tim AI
  3. preprocessing + feature extraction
  4. anomaly detection (model tim AI atau Isolation Forest on-the-fly, + aturan)
  5. bentuk payload batch (1 runId per cycle, dipecah per 15 result)
  6. POST ke backend dengan retry; gagal -> outbox
"""
from __future__ import annotations

import asyncio
import logging
import math
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any, Callable

import httpx
import numpy as np

from .backend import BackendClient, BackendError, MonitoringTarget, SubmitOutcome, SubmitStatus
from .config import InferenceSettings
from .detector import Detection, detect, summarize_probe_scores
from .outbox import Outbox
from .probe_models import ProbeModel, find_probe_model, load_probe_models
from .prometheus import PrometheusClient, PrometheusError, compute_step, target_selector
from .timeseries import (
    Arrays, WindowSpec, align_to_grid, clean, extract_window_features, make_grid, sliding_windows,
)

log = logging.getLogger("moneta.inference")

MAX_BASELINE_WINDOWS = 400


def iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def sanitize(obj: Any) -> Any:
    """Pastikan bisa di-JSON-kan: NaN/inf -> None, tipe numpy -> tipe Python."""
    if isinstance(obj, dict):
        return {str(k): sanitize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [sanitize(v) for v in obj]
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        f = float(obj)
        return f if math.isfinite(f) else None
    return obj


def to_result(target: MonitoringTarget, d: Detection) -> dict[str, Any]:
    r: dict[str, Any] = {
        "targetId": target.id,
        "isAnomaly": d.is_anomaly,
        "anomalyScore": d.anomaly_score,
        "features": sanitize(d.features),
        "reasonCodes": d.reason_codes,
    }
    if d.is_anomaly:
        r.update(severity=d.severity, incidentType=d.incident_type, title=d.title, description=d.description)
    return r


def chunk(items: list, size: int) -> list[list]:
    return [items[i:i + size] for i in range(0, len(items), size)]


class InferenceRunner:
    def __init__(
        self,
        settings: InferenceSettings,
        http_client: httpx.AsyncClient | None = None,
        *,
        clock: Callable[[], float] = time.time,
        sleep=asyncio.sleep,
    ):
        self.s = settings
        self._own_client = http_client is None
        self.http = http_client or httpx.AsyncClient(timeout=settings.http_timeout_seconds)
        self.prom = PrometheusClient(self.http, settings.prometheus_url)
        self.backend = BackendClient(
            self.http, settings.backend_url, settings.backend_token,
            max_attempts=settings.submit_max_attempts,
            backoff_seconds=settings.submit_backoff_seconds,
            backoff_max_seconds=settings.submit_backoff_max_seconds,
            sleep=sleep,
        )
        self.outbox = Outbox(settings.outbox_dir, clock=clock)
        self.probe_models = load_probe_models(settings.probe_models_dir)
        self.clock = clock
        self._sleep = sleep
        self._lock = asyncio.Lock()
        self.last_run: dict[str, Any] | None = None
        self.history: deque[dict[str, Any]] = deque(maxlen=20)

    async def aclose(self) -> None:
        if self._own_client:
            await self.http.aclose()

    @property
    def busy(self) -> bool:
        return self._lock.locked()

    def aligned_window_end(self, now: float | None = None) -> float:
        now = self.clock() if now is None else now
        i = self.s.interval_seconds
        return math.floor((now - self.s.evaluation_delay_seconds) / i) * i

    # ------------------------------------------------------------------ fetch
    async def _fetch(self, t: MonitoringTarget, window_end: float, model: ProbeModel | None):
        total = self.s.baseline_seconds + self.s.window_seconds
        step = compute_step(total, t.interval_seconds, self.s.min_step_seconds)
        n = math.ceil(total / step)
        start = window_end - n * step  # window_end selalu jatuh tepat di grid
        sel = target_selector(t.id)
        queries = {
            "success": f"avg by (target_id) (probe_success{sel})",
            "duration": f"avg by (target_id) (probe_duration_seconds{sel})",
            "up": f"min by (target_id) (up{sel})",
        }
        if t.probe_type in ("HTTP", "HTTPS"):
            queries["http_status"] = f"max by (target_id) (probe_http_status_code{sel})"
        if model and model.phase_metric:
            queries["phases"] = f"avg by (target_id, phase) ({model.phase_metric}{sel})"
        names = list(queries)
        res = await asyncio.gather(*(self.prom.query_range(queries[k], start, window_end, step) for k in names))
        raw = dict(zip(names, res))
        phases = raw.pop("phases", [])
        if model:
            for column, phase in model.phases.items():
                raw[column] = [s for s in phases if s.labels.get("phase") == phase]
        return make_grid(start, window_end, step), raw, step

    # --------------------------------------------------------------- analyze
    def _analyze(self, t: MonitoringTarget, grid, raw, step: int, window_start: float,
                 model: ProbeModel | None) -> Detection:
        df = clean(align_to_grid(grid, raw))
        arr = Arrays.from_frame(df)
        split = int(np.searchsorted(arr.ts, window_start, side="right"))  # ts > window_start = window kini
        base, cur = arr.slice(0, split), arr.slice(split, len(arr))
        points = max(len(cur), 1)
        spec = WindowSpec(points, t.timeout_seconds, t.probe_type in ("HTTP", "HTTPS"))
        current = extract_window_features(cur, spec)
        stride = max(1, points // 5)
        baseline = []
        for w in sliding_windows(base, points, stride):
            baseline.append(extract_window_features(w, spec, with_trend=False))
            if len(baseline) >= MAX_BASELINE_WINDOWS:
                break
        current["stepSeconds"] = step
        probe = summarize_probe_scores(model, model.score(df), window_start) if model else None
        return detect(t, current, baseline, self.s, probe)

    async def _process_target(self, t, sem, window_start, window_end):
        async with sem:
            model = find_probe_model(self.probe_models, t)
            grid, raw, step = await self._fetch(t, window_end, model)
            return await asyncio.to_thread(self._analyze, t, grid, raw, step, window_start, model)

    # ---------------------------------------------------------------- deliver
    async def _deliver(self, payload: dict[str, Any], batch_index: int, attempts: int | None = None,
                       outbox_path=None) -> dict[str, Any]:
        """Kirim satu batch. Retry transient memakai payload identik (lihat BackendClient)."""
        current = payload
        dropped: list[str] = []
        while True:
            out: SubmitOutcome = await self.backend.submit_batch(current, attempts)
            if out.status is SubmitStatus.OK:
                if outbox_path:
                    self.outbox.remove(outbox_path)
                return {"status": "sent", "attempts": out.attempts, "dropped": dropped,
                        "summary": (out.response or {}).get("summary")}

            if out.status is SubmitStatus.TARGET_REJECTED:
                # 404/409: target dihapus/nonaktif setelah diambil. Transaksi backend
                # di-rollback seluruhnya, jadi aman mengirim ulang (runId sama) tanpa target itu.
                ids = [r["targetId"] for r in current["results"]]
                bad = {out.rejected_target_id} if out.rejected_target_id in ids else set()
                if not bad:
                    try:
                        active = {t.id for t in await self.backend.get_active_targets()}
                        bad = {i for i in ids if i not in active}
                    except BackendError as e:
                        log.warning("Cannot refresh targets after %s: %s", out.http_status, e)
                if not bad:
                    out = SubmitOutcome(SubmitStatus.FAILED, out.attempts, out.http_status, out.message)
                else:
                    dropped += sorted(bad)
                    log.warning("run=%s: dropping rejected target(s) %s (%s)", current["runId"], sorted(bad), out.message)
                    remaining = [r for r in current["results"] if r["targetId"] not in bad]
                    if not remaining:
                        if outbox_path:
                            self.outbox.remove(outbox_path)
                        return {"status": "dropped", "attempts": out.attempts, "dropped": dropped}
                    current = dict(current, results=remaining)
                    if outbox_path:  # simpan versi yang sudah dipangkas
                        entry = self.outbox.load(outbox_path)
                        entry["payload"] = current
                        Outbox._write(outbox_path, entry)
                    continue

            if out.status is SubmitStatus.INVALID:
                entry = {"payload": current, "batchIndex": batch_index, "errors": out.errors,
                         "lastError": out.message, "attempts": out.attempts}
                self.outbox.dead_letter(outbox_path, entry, f"HTTP {out.http_status}: {out.message}")
                return {"status": "invalid", "attempts": out.attempts, "error": out.message, "errors": out.errors}

            # FAILED / UNAUTHORIZED -> simpan ke outbox, dicoba lagi cycle berikutnya
            err = f"{out.status.value} (HTTP {out.http_status}): {out.message}"
            path = self.outbox.save(current, batch_index, err, out.attempts)
            log.error("run=%s batch %d not delivered (%s); saved to outbox %s",
                      current["runId"], batch_index, err, path.name)
            return {"status": "queued", "attempts": out.attempts, "error": err, "dropped": dropped}

    async def flush_outbox(self) -> list[dict[str, Any]]:
        results = []
        for path in self.outbox.pending():
            try:
                entry = self.outbox.load(path)
            except (OSError, ValueError) as e:
                log.error("Corrupt outbox entry %s: %s", path, e)
                continue
            if self.clock() - float(entry.get("createdAt", 0)) > self.s.outbox_max_age_seconds:
                self.outbox.dead_letter(path, entry, "expired")
                results.append({"file": path.name, "status": "expired"})
                continue
            res = await self._deliver(entry["payload"], int(entry.get("batchIndex", 0)), outbox_path=path)
            results.append({"file": path.name, "runId": entry["payload"]["runId"], **res})
            if res["status"] == "queued":
                break  # backend masih bermasalah; jangan habiskan waktu cycle ini
        return results

    # ------------------------------------------------------------------ cycle
    async def run_cycle(self, window_end: float | None = None) -> dict[str, Any]:
        async with self._lock:
            started = self.clock()
            run_id = str(uuid.uuid4())
            window_end = self.aligned_window_end(started) if window_end is None else float(window_end)
            window_start = window_end - self.s.window_seconds
            summary: dict[str, Any] = {
                "runId": run_id, "startedAt": iso(started),
                "window": {"start": iso(window_start), "end": iso(window_end)},
                "targets": 0, "analyzed": 0, "anomalies": 0, "errors": [], "batches": [], "outbox": [],
            }
            try:
                summary["outbox"] = await self.flush_outbox()
                targets = await self.backend.get_active_targets()
                summary["targets"] = len(targets)
                sem = asyncio.Semaphore(self.s.concurrency)
                outcomes = await asyncio.gather(
                    *(self._process_target(t, sem, window_start, window_end) for t in targets),
                    return_exceptions=True,
                )
                results = []
                for t, o in zip(targets, outcomes):
                    if isinstance(o, BaseException):
                        kind = "prometheus" if isinstance(o, PrometheusError) else type(o).__name__
                        log.warning("target %s (%s) skipped: %s", t.id, t.name, o)
                        summary["errors"].append({"targetId": t.id, "type": kind, "error": str(o)[:300]})
                        continue
                    results.append(to_result(t, o))
                summary["analyzed"] = len(results)
                summary["anomalies"] = sum(r["isAnomaly"] for r in results)

                evaluated_at = iso(self.clock())
                for i, part in enumerate(chunk(results, self.s.batch_size)):
                    payload = {
                        "runId": run_id,
                        "modelName": self.s.model_name,
                        "modelVersion": self.s.model_version,
                        "evaluatedAt": evaluated_at,
                        "window": {"start": iso(window_start), "end": iso(window_end)},
                        "results": part,
                    }
                    res = await self._deliver(payload, i)
                    summary["batches"].append({"index": i, "size": len(part), **res})
            except BackendError as e:
                log.error("run=%s aborted: %s", run_id, e)
                summary["errors"].append({"type": "backend", "error": str(e)[:300]})
            except Exception as e:  # jangan sampai scheduler mati
                log.exception("run=%s crashed", run_id)
                summary["errors"].append({"type": type(e).__name__, "error": str(e)[:300]})
            summary["finishedAt"] = iso(self.clock())
            summary["durationSeconds"] = round(self.clock() - started, 3)
            self.last_run = summary
            self.history.appendleft({k: summary[k] for k in ("runId", "startedAt", "targets", "anomalies")}
                                    | {"batches": [b["status"] for b in summary["batches"]],
                                       "errors": len(summary["errors"])})
            log.info("run=%s window=%s..%s targets=%d analyzed=%d anomalies=%d batches=%s",
                     run_id, summary["window"]["start"], summary["window"]["end"], summary["targets"],
                     summary["analyzed"], summary["anomalies"], [b["status"] for b in summary["batches"]])
            return summary

    async def run_forever(self) -> None:
        log.info("Inference scheduler started: every %ss, window %ss, baseline %ss",
                 self.s.interval_seconds, self.s.window_seconds, self.s.baseline_seconds)
        last_end = None
        while True:
            end = self.aligned_window_end()
            if end != last_end:
                await self.run_cycle(end)
                last_end = end
            wait = end + self.s.interval_seconds + self.s.evaluation_delay_seconds - self.clock()
            await self._sleep(max(1.0, wait))
