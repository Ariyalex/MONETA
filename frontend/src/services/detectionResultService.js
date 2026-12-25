import api from "./api.js";

async function getAllDetectionResults(params = {}) {
  const items = [];
  let page = 1;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await api.get("/detection-results", {
      params: { ...params, page, limit: 100 },
    });
    const result = response.data.data;

    items.push(...(result.items || []));
    hasNextPage = page < (result.pagination?.totalPages ?? 0);
    page += 1;
  }

  return items;
}

export async function getAnomalies() {
  return getAllDetectionResults({ isAnomaly: true });
}

export async function getTargetDetectionResults(targetId) {
  return getAllDetectionResults({ targetId });
}

export async function getIncidentDetectionResults(incidentId) {
  return getAllDetectionResults({ incidentId });
}

export async function getDetectionResultsPage(params = {}, page = 1, limit = 10) {
  const response = await api.get("/detection-results", {
    params: { ...params, page, limit },
  });
  const result = response.data.data || {};
  const items = result.items || [];
  const pagination = result.pagination || {};

  return {
    items,
    pagination: {
      page: pagination.page ?? page,
      limit: pagination.limit ?? limit,
      totalItems: pagination.totalItems ?? items.length,
      totalPages: pagination.totalPages ?? 1,
    },
  };
}
