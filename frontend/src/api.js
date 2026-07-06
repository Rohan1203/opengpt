import { getAuthHeaders } from "./auth.js";

const BASE = window.location.port === "8000" ? "http://localhost:8000" : "/api";

function authJson() {
  return { "Content-Type": "application/json", ...getAuthHeaders() };
}

export async function fetchModels() {
  const res = await fetch(`${BASE}/models`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchModelInfo(name) {
  const res = await fetch(`${BASE}/models/${encodeURIComponent(name)}/info`, { headers: getAuthHeaders() });
  return res.json();
}

export async function pullModel(name) {
  return fetch(`${BASE}/models/pull`, {
    method: "POST",
    headers: authJson(),
    body: JSON.stringify({ name }),
  });
}

export async function deleteModel(name) {
  return fetch(`${BASE}/models/${encodeURIComponent(name)}`, {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
}

export async function setModelEnabled(name, enabled) {
  return fetch(`${BASE}/models/${encodeURIComponent(name)}/enabled`, {
    method: "PATCH",
    headers: authJson(),
    body: JSON.stringify({ enabled }),
  });
}

export async function sendChat(payload, signal) {
  return fetch(`${BASE}/chat`, {
    method: "POST",
    headers: authJson(),
    body: JSON.stringify(payload),
    signal,
  });
}
