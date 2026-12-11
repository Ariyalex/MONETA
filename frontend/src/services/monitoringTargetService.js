import api from "./api.js";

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

export function getMonitoringTargets() {
  return getAllPages("/monitoring-targets");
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

export async function getMonitoringHistory(id, range = "1h") {
  const response = await api.get(`/monitoring-targets/${id}/history`, {
    params: { range },
  });
  return response.data.data;
}
