import api from "./api.js";

export async function getAnomalies() {
  const items = [];
  let page = 1;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await api.get("/detection-results", {
      params: { page, limit: 100, isAnomaly: true },
    });
    const result = response.data.data;

    items.push(...result.items);
    hasNextPage = page < result.pagination.totalPages;
    page += 1;
  }

  return items;
}
