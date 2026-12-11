import api from "./api.js";

export async function getCurrentUser() {
  const response = await api.get("/auth/me");
  return response.data.data.user;
}

export async function login(credentials) {
  const response = await api.post("/auth/login", credentials);
  return response.data.data.user;
}

export async function logout() {
  await api.post("/auth/logout");
}
