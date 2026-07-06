import { state } from "./state.js";
import { fetchModels, fetchModelInfo, pullModel, deleteModel, setModelEnabled } from "./api.js";
import { updateContextBar, escapeHtml } from "./ui.js";

export async function loadModels(onModelChange) {
  const select = document.getElementById("model-select");
  try {
    const data = await fetchModels();
    if (!data.models || data.models.length === 0) {
      select.innerHTML = '<option value="">No models — run: ollama pull llama3.2</option>';
      return;
    }
    select.innerHTML = data.models.map((m) => `<option value="${m.name}">${m.name}</option>`).join("");
    state.currentModel = select.value;

    select.addEventListener("change", async (e) => {
      state.currentModel = e.target.value;
      const info = await fetchModelInfo(state.currentModel).catch(() => ({ context_length: 4096 }));
      state.contextLength = info.context_length || 4096;
      updateContextBar(state.totalTokensUsed);
      if (onModelChange) onModelChange();
    });
  } catch {
    select.innerHTML = '<option value="">Backend not running</option>';
  }
}

export async function refreshModelDropdown() {
  const select = document.getElementById("model-select");
  const current = state.currentModel;
  try {
    const data = await fetchModels();
    if (!data.models) return;
    select.innerHTML = data.models.map((m) => `<option value="${m.name}">${m.name}</option>`).join("");
    if (current && select.querySelector(`option[value="${current}"]`)) {
      select.value = current;
    }
    state.currentModel = select.value;
  } catch { /* ignore */ }
}

function formatBytes(bytes) {
  if (!bytes) return "";
  const gb = bytes / 1e9;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / 1e6).toFixed(0)} MB`;
}

async function renderInstalledModels() {
  const container = document.getElementById("installed-models");
  container.innerHTML = '<div class="no-models">Loading...</div>';
  try {
    const data = await fetchModels();
    if (!data.models || data.models.length === 0) {
      container.innerHTML = '<div class="no-models">No models installed yet.</div>';
      return;
    }
    container.innerHTML = "";
    for (const { name, enabled } of data.models) {
      const row = document.createElement("div");
      row.className = "model-row";
      row.innerHTML = `
        <div class="model-row-info">
          <div class="model-row-name">${escapeHtml(name)}</div>
        </div>
        <button class="model-row-toggle ${enabled ? "enabled" : "disabled"}" data-name="${escapeHtml(name)}" data-enabled="${enabled}">
          ${enabled ? "Enabled" : "Disabled"}
        </button>
        <button class="model-row-delete" data-name="${escapeHtml(name)}">Delete</button>
      `;
      row.querySelector(".model-row-toggle").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        const nowEnabled = btn.dataset.enabled === "true";
        await setModelEnabled(name, !nowEnabled);
        await renderInstalledModels();
        await refreshModelDropdown();
      });
      row.querySelector(".model-row-delete").addEventListener("click", async () => {
        if (!confirm(`Delete ${name}?`)) return;
        await deleteModel(name);
        await renderInstalledModels();
        await refreshModelDropdown();
      });
      container.appendChild(row);
    }
  } catch {
    container.innerHTML = '<div class="no-models">Could not reach backend.</div>';
  }
}

async function handlePull(name) {
  const btn = document.getElementById("pull-btn");
  const progress = document.getElementById("pull-progress");
  const statusEl = document.getElementById("pull-status");
  const fill = document.getElementById("pull-fill");

  btn.disabled = true;
  progress.classList.remove("hidden");
  fill.className = "";
  fill.style.width = "0%";
  statusEl.textContent = "Starting...";

  try {
    const res = await pullModel(name);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.trim()) continue;
        const data = JSON.parse(line);
        const status = data.status || "";
        if (data.total && data.completed) {
          const pct = Math.round((data.completed / data.total) * 100);
          fill.style.width = pct + "%";
          statusEl.textContent = `${status} — ${pct}% (${formatBytes(data.completed)} / ${formatBytes(data.total)})`;
        } else {
          statusEl.textContent = status;
        }
        if (status === "success") {
          fill.style.width = "100%";
          fill.classList.add("done");
          statusEl.textContent = `${name} pulled successfully.`;
          await renderInstalledModels();
          await refreshModelDropdown();
        }
      }
    }
  } catch {
    statusEl.textContent = "Error: pull failed.";
    fill.classList.add("error");
  } finally {
    btn.disabled = false;
  }
}

export function initModelManager() {
  document.getElementById("models-btn").addEventListener("click", () => {
    document.getElementById("models-modal").classList.remove("hidden");
    renderInstalledModels();
  });

  document.getElementById("models-modal-close").addEventListener("click", () => {
    document.getElementById("models-modal").classList.add("hidden");
  });

  document.getElementById("models-modal").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
  });

  document.getElementById("pull-btn").addEventListener("click", () => {
    const name = document.getElementById("pull-input").value.trim();
    if (name) handlePull(name);
  });

  document.getElementById("pull-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("pull-btn").click();
  });
}
