"""Client untuk endpoint Internal AI di backend.

- GET  /api/internal/ai/monitoring-targets  -> daftar target aktif
- POST /api/internal/ai/detection-results   -> kirim satu batch hasil inference

Retry: kegagalan sementara (network error, timeout, 408/425/429/5xx) dikirim ulang
dengan payload yang SAMA PERSIS (runId sama). Backend idempoten berdasarkan
`runId:targetId`, jadi kiriman ulang tidak menghasilkan detection/incident ganda.
"""
from __future__ import annotations

import asyncio
import logging
import random
import re
from dataclasses import dataclass, field
from enum import Enum
from typing import Any

import httpx

log = logging.getLogger("moneta.inference.backend")

TARGETS_PATH = "/api/internal/ai/monitoring-targets"
RESULTS_PATH = "/api/internal/ai/detection-results"

TRANSIENT_STATUS = {408, 425, 429, 500, 502, 503, 504}
_UUID_RE = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")


class BackendError(Exception):
    pass


@dataclass(frozen=True)
class MonitoringTarget:
    id: str
    name: str
    address: str
    probe_type: str
    interval_seconds: int
    timeout_seconds: int

    @classmethod
    def from_api(cls, d: dict[str, Any]) -> "MonitoringTarget":
        return cls(
            id=str(d["id"]),
            name=str(d.get("name") or ""),
            address=str(d.get("address") or ""),
            probe_type=str(d.get("probeType") or "").upper(),
            interval_seconds=int(d.get("intervalSeconds") or 15),
            timeout_seconds=int(d.get("timeoutSeconds") or 10),
        )


class SubmitStatus(str, Enum):
    OK = "ok"                        # 200, tersimpan (atau duplikat yang sudah tersimpan)
    TARGET_REJECTED = "target_rejected"  # 404/409: target hilang / nonaktif
    INVALID = "invalid"              # 400: payload tidak valid, retry tidak akan menolong
    UNAUTHORIZED = "unauthorized"    # 401/403: token salah -> simpan di outbox
    FAILED = "failed"                # gagal sementara setelah semua percobaan -> outbox


@dataclass
class SubmitOutcome:
    status: SubmitStatus
    attempts: int
    http_status: int | None = None
    message: str = ""
    response: dict[str, Any] | None = None
    rejected_target_id: str | None = None
    errors: list[Any] = field(default_factory=list)


def _retry_after(resp: httpx.Response) -> float | None:
    raw = resp.headers.get("retry-after")
    if not raw:
        return None
    try:
        return max(0.0, float(raw))
    except ValueError:
        return None


class BackendClient:
    def __init__(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        token: str,
        *,
        max_attempts: int = 5,
        backoff_seconds: float = 2.0,
        backoff_max_seconds: float = 60.0,
        sleep=asyncio.sleep,
    ):
        self._client = client
        self._base = base_url.rstrip("/")
        self._headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
        self.max_attempts = max_attempts
        self.backoff = backoff_seconds
        self.backoff_max = backoff_max_seconds
        self._sleep = sleep

    def _delay(self, attempt: int) -> float:
        base = min(self.backoff_max, self.backoff * (2 ** (attempt - 1)))
        return base * (0.8 + 0.4 * random.random())  # jitter +-20%

    async def get_active_targets(self, attempts: int = 3) -> list[MonitoringTarget]:
        last: Exception | None = None
        for attempt in range(1, attempts + 1):
            try:
                resp = await self._client.get(self._base + TARGETS_PATH, headers=self._headers)
                if resp.status_code == 200:
                    body = resp.json()
                    return [MonitoringTarget.from_api(t) for t in body.get("data") or []]
                if resp.status_code not in TRANSIENT_STATUS:
                    raise BackendError(f"GET monitoring-targets failed: HTTP {resp.status_code} {resp.text[:300]}")
                last = BackendError(f"HTTP {resp.status_code}")
            except httpx.HTTPError as e:
                last = e
            if attempt < attempts:
                await self._sleep(self._delay(attempt))
        raise BackendError(f"GET monitoring-targets failed after {attempts} attempts: {last!r}")

    async def submit_batch(self, payload: dict[str, Any], max_attempts: int | None = None) -> SubmitOutcome:
        """Kirim satu batch. Payload TIDAK diubah di antara percobaan."""
        attempts = max_attempts or self.max_attempts
        run_id = payload.get("runId")
        last_msg = ""
        last_status: int | None = None
        for attempt in range(1, attempts + 1):
            delay: float | None = None
            try:
                resp = await self._client.post(self._base + RESULTS_PATH, json=payload, headers=self._headers)
            except httpx.HTTPError as e:
                last_msg, last_status = f"network error: {e!r}", None
                log.warning("submit run=%s attempt %d/%d: %s", run_id, attempt, attempts, last_msg)
            else:
                last_status = resp.status_code
                body = _safe_json(resp)
                msg = str(body.get("message", "")) if isinstance(body, dict) else resp.text[:300]
                if resp.status_code == 200:
                    return SubmitOutcome(SubmitStatus.OK, attempt, 200, msg, body.get("data") if isinstance(body, dict) else None)
                if resp.status_code in (404, 409):
                    m = _UUID_RE.search(msg)
                    return SubmitOutcome(
                        SubmitStatus.TARGET_REJECTED, attempt, resp.status_code, msg,
                        rejected_target_id=m.group(0).lower() if m else None,
                    )
                if resp.status_code == 400 or resp.status_code == 422:
                    errs = body.get("errors", []) if isinstance(body, dict) else []
                    return SubmitOutcome(SubmitStatus.INVALID, attempt, resp.status_code, msg, errors=errs)
                if resp.status_code in (401, 403):
                    return SubmitOutcome(SubmitStatus.UNAUTHORIZED, attempt, resp.status_code, msg)
                last_msg = f"HTTP {resp.status_code}: {msg}"
                log.warning("submit run=%s attempt %d/%d: %s", run_id, attempt, attempts, last_msg)
                if resp.status_code not in TRANSIENT_STATUS and resp.status_code < 500:
                    # status 4xx lain yang tidak dikenal -> anggap gagal sementara, simpan ke outbox
                    break
                delay = _retry_after(resp)
            if attempt < attempts:
                await self._sleep(delay if delay is not None else self._delay(attempt))
        return SubmitOutcome(SubmitStatus.FAILED, attempts, last_status, last_msg)


def _safe_json(resp: httpx.Response) -> Any:
    try:
        return resp.json()
    except ValueError:
        return {}
