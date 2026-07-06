import { getAuthHeaders } from "./auth.js";
import { escapeHtml } from "./ui.js";

const BASE = window.location.port === "8000" ? "http://localhost:8000" : "/api";

async function apiFetch(path, opts = {}) {
  return fetch(`${BASE}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...getAuthHeaders(), ...(opts.headers || {}) },
  });
}

async function renderKeysList() {
  const container = document.getElementById("keys-list");
  container.innerHTML = '<div class="no-models">Loading...</div>';
  try {
    const res = await apiFetch("/admin/keys");
    const data = await res.json();
    if (!data.keys?.length) {
      container.innerHTML = '<div class="no-models">No active keys.</div>';
      return;
    }
    container.innerHTML = "";
    for (const k of data.keys) {
      const row = document.createElement("div");
      row.className = "model-row";
      const date = new Date(k.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      row.innerHTML = `
        <div class="model-row-info">
          <div class="model-row-name">${escapeHtml(k.name)}</div>
          <div class="model-row-size">
            <span class="role-badge ${k.role === "admin" ? "role-admin" : "role-user"}">${escapeHtml(k.role)}</span>
            <span>Created ${date}</span>
          </div>
        </div>
        <button class="model-row-delete" data-id="${k.id}">Revoke</button>
      `;
      row.querySelector(".model-row-delete").addEventListener("click", async () => {
        if (!confirm(`Revoke key "${k.name}"?`)) return;
        await apiFetch(`/admin/keys/${k.id}`, { method: "DELETE" });
        await renderKeysList();
      });
      container.appendChild(row);
    }
  } catch {
    container.innerHTML = '<div class="no-models">Could not load keys.</div>';
  }
}

async function generateKey() {
  const name = document.getElementById("key-name-input").value.trim();
  const role = document.getElementById("key-role-select").value;
  if (!name) return;

  const btn = document.getElementById("key-gen-btn");
  btn.disabled = true;

  try {
    const res = await apiFetch("/admin/keys", {
      method: "POST",
      body: JSON.stringify({ name, role }),
    });
    const data = await res.json();

    // Show the key once
    document.getElementById("new-key-value").textContent = data.key;
    document.getElementById("new-key-display").classList.remove("hidden");
    document.getElementById("key-name-input").value = "";
    await renderKeysList();
  } catch {
    alert("Failed to generate key.");
  } finally {
    btn.disabled = false;
  }
}

export function initKeysManager() {
  document.getElementById("keys-btn").addEventListener("click", () => {
    document.getElementById("keys-modal").classList.remove("hidden");
    document.getElementById("new-key-display").classList.add("hidden");
    renderKeysList();
  });

  document.getElementById("keys-modal-close").addEventListener("click", () => {
    document.getElementById("keys-modal").classList.add("hidden");
  });

  document.getElementById("keys-modal").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
  });

  document.getElementById("key-gen-btn").addEventListener("click", generateKey);

  document.getElementById("key-name-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") generateKey();
  });

  document.getElementById("copy-key-btn").addEventListener("click", () => {
    const val = document.getElementById("new-key-value").textContent;
    navigator.clipboard.writeText(val).then(() => {
      document.getElementById("copy-key-btn").textContent = "Copied!";
      setTimeout(() => { document.getElementById("copy-key-btn").textContent = "Copy"; }, 2000);
    });
  });
}
