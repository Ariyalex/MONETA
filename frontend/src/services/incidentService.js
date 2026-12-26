import api from "./api.js";

export async function getIncidents() {
  const items = [];
  let page = 1;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await api.get("/incidents", {
      params: { page, limit: 100 },
    });
    const result = response.data.data;

    items.push(...result.items);
    hasNextPage = page < result.pagination.totalPages;
    page += 1;
  }

  return items;
}

export async function getIncidentById(id) {
  const response = await api.get(`/incidents/${id}`);
  return response.data.data;
}

export async function getIncidentEvents(id) {
  const items = [];
  let page = 1;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await api.get(`/incidents/${id}/events`, {
      params: { page, limit: 100 },
    });
    const result = response.data.data;

    items.push(...(result.items || []));
    hasNextPage = page < (result.pagination?.totalPages ?? 0);
    page += 1;
  }

  return items;
}

export async function updateIncidentStatus(id, status, note) {
  const response = await api.patch(`/incidents/${id}/status`, {
    status,
    ...(note ? { note } : {}),
  });
  return response.data.data.incident;
}

export async function addIncidentNote(id, note) {
  const response = await api.post(`/incidents/${id}/notes`, { note });
  return response.data.data;
}
