"""Client Prometheus HTTP API (query_range) untuk mengambil time series per target."""
from __future__ import annotations

import json
import math
from dataclasses import dataclass

import httpx

# Batas Prometheus: maksimal 11.000 titik per series pada satu query_range
MAX_POINTS_PER_SERIES = 11_000


class PrometheusError(Exception):
    pass


@dataclass(frozen=True)
class Series:
    """Satu time series: list (unix_ts, value)."""
    labels: dict[str, str]
    points: list[tuple[float, float]]


def target_selector(target_id: str) -> str:
    # json.dumps meng-escape nilai label (sama seperti backend: JSON.stringify)
    return "{target_id=" + json.dumps(target_id) + "}"


def compute_step(range_seconds: float, interval_seconds: int, min_step: int) -> int:
    step = max(int(interval_seconds or 0), min_step, 1)
    need = math.ceil(range_seconds / (MAX_POINTS_PER_SERIES - 1))
    return max(step, need)


class PrometheusClient:
    def __init__(self, client: httpx.AsyncClient, base_url: str):
        self._client = client
        self._base = base_url.rstrip("/")

    async def query_range(self, query: str, start: float, end: float, step: int) -> list[Series]:
        params = {"query": query, "start": f"{start:.3f}", "end": f"{end:.3f}", "step": f"{step}s"}
        try:
            resp = await self._client.get(f"{self._base}/api/v1/query_range", params=params)
        except httpx.HTTPError as e:
            raise PrometheusError(f"Unable to reach Prometheus: {e!r}") from e
        try:
            body = resp.json()
        except ValueError as e:
            raise PrometheusError(f"Invalid JSON from Prometheus (HTTP {resp.status_code})") from e
        if resp.status_code != 200 or body.get("status") != "success":
            raise PrometheusError(
                f"Prometheus query failed (HTTP {resp.status_code}): {body.get('error', 'unknown error')}"
            )
        data = body.get("data") or {}
        if data.get("resultType") != "matrix":
            raise PrometheusError(f"Unexpected resultType: {data.get('resultType')}")
        out: list[Series] = []
        for item in data.get("result") or []:
            pts = []
            for ts, raw in item.get("values") or []:
                try:
                    v = float(raw)
                except (TypeError, ValueError):
                    continue
                if math.isfinite(v):
                    pts.append((float(ts), v))
            out.append(Series(labels=item.get("metric") or {}, points=pts))
        return out
