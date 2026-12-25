import api from "./api.js";
import {
  computeSeriesStats,
  enrichTargetsWithPrometheus,
  getPrometheusTargetHistory,
  getPrometheusTargets,
} from "./prometheusService.js";

async function getAllPages(path, params = {}) {
  const items = [];
  let page = 1;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await api.get(path, {
      params: { ...params, page, limit: 100 },
    });
    const result = response.data.data;

    items.push(...result.items);
    hasNextPage = page < result.pagination.totalPages;
    page += 1;
  }

  return items;
}

export async function getMonitoringTargetsWithMeta() {
  try {
    const dbTargets = await getAllPages("/monitoring-targets");
    if (dbTargets.length > 0) {
      const enriched = await enrichTargetsWithPrometheus(dbTargets);
      return { items: enriched, source: "backend", apiAvailable: true };
    }

    const promTargets = await getPrometheusTargets();
    if (promTargets.length > 0) {
      return { items: promTargets, source: "prometheus", apiAvailable: true };
    }

    return { items: [], source: "backend", apiAvailable: true };
  } catch (error) {
    if (error.response?.status === 404 || error.response?.status === 502) {
      const promTargets = await getPrometheusTargets();
      return { items: promTargets, source: "prometheus", apiAvailable: false };
    }
    throw error;
  }
}

export async function getMonitoringTargetById(id) {
  const response = await api.get(`/monitoring-targets/${id}`);
  return response.data.data.target;
}

export async function getMonitoringTargets() {
  const result = await getMonitoringTargetsWithMeta();
  return result.items;
}

export async function createMonitoringTarget(target) {
  const response = await api.post("/monitoring-targets", target);
  return response.data.data.target;
}

export async function updateMonitoringTarget(id, changes) {
  const response = await api.patch(`/monitoring-targets/${id}`, changes);
  return response.data.data.target;
}

export async function updateMonitoringTargetStatus(id, isActive) {
  const response = await api.patch(`/monitoring-targets/${id}/status`, {
    isActive,
  });
  return response.data.data.target;
}

export async function deleteMonitoringTarget(id) {
  await api.delete(`/monitoring-targets/${id}`);
}

// Rentang yang didukung endpoint riwayat backend.
const BACKEND_HISTORY_RANGES = new Set(["1h", "6h", "24h", "7d"]);

export async function getMonitoringHistory(targetOrId, range = "1h") {
  const isObject = typeof targetOrId === "object" && targetOrId !== null;
  const target = isObject ? targetOrId : { id: targetOrId };

  // Target dari Prometheus atau rentang yang belum didukung backend
  // (mis. 15m) diambil langsung dari Prometheus.
  if (target.source === "prometheus" || !BACKEND_HISTORY_RANGES.has(range)) {
    return getPrometheusTargetHistory(target, range);
  }

  try {
    const response = await api.get(`/monitoring-targets/${target.id}/history`, {
      params: { range },
    });
    const history = response.data.data;
    const durationSeries = history?.series?.probeDurationSeconds || [];
    const successSeries = history?.series?.probeSuccess || [];
    const httpSeries = history?.series?.httpStatusCode || [];

    const successMap = new Map(
      successSeries.map((pt) => [pt.timestamp, pt.value]),
    );
    const httpMap = new Map(
      httpSeries.map((pt) => [pt.timestamp, pt.value]),
    );

    const points = durationSeries.map((point) => {
      const date = new Date(point.timestamp);
      return {
        timestamp: point.timestamp,
        unix: Math.floor(date.getTime() / 1000),
        time: date.toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        latencyMs:
          point.value == null ? null : Number((point.value * 1000).toFixed(2)),
        probeSuccess: successMap.get(point.timestamp) ?? null,
        httpStatusCode: httpMap.get(point.timestamp) ?? null,
      };
    });

    if (points.length === 0) {
      return getPrometheusTargetHistory(target, range);
    }

    let phases = [];
    try {
      const promHistory = await getPrometheusTargetHistory(target, range);
      phases = promHistory.phases || [];
    } catch {
      phases = [];
    }

    return {
      source: "backend",
      range,
      points,
      phases,
      stats: computeSeriesStats(points),
    };
  } catch (error) {
    if (error.response?.status === 404 || error.response?.status === 502) {
      return getPrometheusTargetHistory(target, range);
    }
    throw error;
  }
}
