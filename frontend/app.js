// In production nginx proxies /api/ → backend. For local dev without Docker set to http://localhost:8000
const API = window.location.port === "8000" ? "http://localhost:8000" : "/api";

// ── State ──────────────────────────────────────────────────────────────────────

let currentModel = "";
let contextLength = 4096;

// Active thread state
let activeThreadId = null;
let history = [];
let messageLog = [];
let totalTokensUsed = 0;

// ── Thread storage ─────────────────────────────────────────────────────────────

function getThreads() {
  return JSON.parse(localStorage.getItem("threads") || "[]");
}

function saveThreads(threads) {
  localStorage.setItem("threads", JSON.stringify(threads));
}

function getActiveId() {
  return localStorage.getItem("active_thread_id");
}

function setActiveId(id) {
  localStorage.setItem("active_thread_id", id);
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function createThread() {
  const thread = {
    id: generateId(),
    title: "New Chat",
    model: currentModel,
    history: [],
    messageLog: [],
    totalTokensUsed: 0,
    createdAt: Date.now(),
  };
  const threads = getThreads();
  threads.unshift(thread);
  saveThreads(threads);
  return thread;
}

function saveActiveThread() {
  if (!activeThreadId) return;
  const threads = getThreads();
  const idx = threads.findIndex((t) => t.id === activeThreadId);
  if (idx === -1) return;
  threads[idx] = {
    ...threads[idx],
    model: currentModel,
    history,
    messageLog,
    totalTokensUsed,
  };
  saveThreads(threads);
}

function deleteThread(id) {
  let threads = getThreads();
  threads = threads.filter((t) => t.id !== id);
  saveThreads(threads);

  if (activeThreadId === id) {
    if (threads.length > 0) {
      loadThread(threads[0].id);
    } else {
      const fresh = createThread();
      loadThread(fresh.id);
    }
  }
  renderThreadList();
}

function loadThread(id) {
  const threads = getThreads();
  const thread = threads.find((t) => t.id === id);
  if (!thread) return;

  activeThreadId = id;
  setActiveId(id);

  history = thread.history || [];
  messageLog = thread.messageLog || [];
  totalTokensUsed = thread.totalTokensUsed || 0;

  // restore model selection
  const select = document.getElementById("model-select");
  if (thread.model && select.querySelector(`option[value="${thread.model}"]`)) {
    select.value = thread.model;
    currentModel = thread.model;
    loadModelInfo(currentModel);
  }

  document.getElementById("thread-title").textContent = thread.title;

  // re-render messages
  const container = document.getElementById("messages");
  container.innerHTML = "";
  for (const msg of messageLog) {
    const { div } = addMessage(msg.role, msg.content, false);
    if (msg.stats) addTokenStats(div, msg.stats);
  }

  updateContextBar(totalTokensUsed);
  renderThreadList();
  scrollToBottom();
}

// ── Sidebar rendering ──────────────────────────────────────────────────────────

function renderThreadList() {
  const list = document.getElementById("thread-list");
  const threads = getThreads();
  list.innerHTML = "";

  if (threads.length === 0) {
    list.innerHTML = '<div style="font-size:0.75rem;color:#333;padding:12px 10px;">No chats yet</div>';
    return;
  }

  for (const thread of threads) {
    const item = document.createElement("div");
    item.className = "thread-item" + (thread.id === activeThreadId ? " active" : "");
    item.dataset.id = thread.id;

    const date = new Date(thread.createdAt);
    const dateStr = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });

    item.innerHTML = `
      <div class="thread-info">
        <div class="thread-name">${escapeHtml(thread.title)}</div>
        <div class="thread-meta">${escapeHtml(thread.model || "")} &middot; ${dateStr}</div>
      </div>
      <button class="thread-delete" data-id="${thread.id}" title="Delete">&#10005;</button>
    `;

    item.addEventListener("click", (e) => {
      if (e.target.closest(".thread-delete")) return;
      if (thread.id !== activeThreadId) loadThread(thread.id);
    });

    item.querySelector(".thread-delete").addEventListener("click", (e) => {
      e.stopPropagation();
      if (confirm(`Delete "${thread.title}"?`)) deleteThread(thread.id);
    });

    list.appendChild(item);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ── Sidebar toggle ─────────────────────────────────────────────────────────────

document.getElementById("sidebar-toggle").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("collapsed");
});

document.getElementById("new-chat-btn").addEventListener("click", () => {
  saveActiveThread();
  const thread = createThread();
  loadThread(thread.id);
});

// ── Model loading ──────────────────────────────────────────────────────────────

async function loadModels() {
  const select = document.getElementById("model-select");
  try {
    const res = await fetch(`${API}/models`);
    const data = await res.json();
    if (data.models.length === 0) {
      select.innerHTML = '<option value="">No models — run: ollama pull llama3.2</option>';
      return;
    }
    select.innerHTML = data.models.map((m) => `<option value="${m}">${m}</option>`).join("");
    currentModel = select.value;

    select.addEventListener("change", async (e) => {
      currentModel = e.target.value;
      await loadModelInfo(currentModel);
      saveActiveThread();
    });
  } catch {
    select.innerHTML = '<option value="">Backend not running</option>';
  }
}

async function loadModelInfo(modelName) {
  try {
    const res = await fetch(`${API}/models/${encodeURIComponent(modelName)}/info`);
    const data = await res.json();
    contextLength = data.context_length || 4096;
    updateContextBar(totalTokensUsed);
  } catch {
    contextLength = 4096;
  }
}

// ── Settings panel ─────────────────────────────────────────────────────────────

document.getElementById("settings-btn").addEventListener("click", () => {
  document.getElementById("settings-panel").classList.toggle("hidden");
  document.getElementById("settings-btn").classList.toggle("active");
});

function bindSlider(id, displayId) {
  const slider = document.getElementById(id);
  const display = document.getElementById(displayId);
  slider.addEventListener("input", () => {
    display.textContent = slider.value;
    saveSettings();
  });
}

bindSlider("temperature", "temp-val");
bindSlider("top-p", "top-p-val");
bindSlider("top-k", "top-k-val");
bindSlider("repeat-penalty", "rp-val");
document.getElementById("system-prompt").addEventListener("input", saveSettings);

function saveSettings() {
  localStorage.setItem("settings", JSON.stringify({
    temperature: document.getElementById("temperature").value,
    top_p: document.getElementById("top-p").value,
    top_k: document.getElementById("top-k").value,
    repeat_penalty: document.getElementById("repeat-penalty").value,
    system_prompt: document.getElementById("system-prompt").value,
  }));
}

function restoreSettings() {
  const raw = localStorage.getItem("settings");
  if (!raw) return;
  const s = JSON.parse(raw);
  const set = (id, valId, val) => {
    if (val === undefined) return;
    document.getElementById(id).value = val;
    document.getElementById(valId).textContent = val;
  };
  set("temperature", "temp-val", s.temperature);
  set("top-p", "top-p-val", s.top_p);
  set("top-k", "top-k-val", s.top_k);
  set("repeat-penalty", "rp-val", s.repeat_penalty);
  if (s.system_prompt) document.getElementById("system-prompt").value = s.system_prompt;
}

function getOptions() {
  return {
    temperature: parseFloat(document.getElementById("temperature").value),
    top_p: parseFloat(document.getElementById("top-p").value),
    top_k: parseInt(document.getElementById("top-k").value),
    repeat_penalty: parseFloat(document.getElementById("repeat-penalty").value),
  };
}

// ── Context bar ────────────────────────────────────────────────────────────────

function updateContextBar(tokensUsed) {
  const pct = Math.min((tokensUsed / contextLength) * 100, 100);
  const fill = document.getElementById("context-fill");
  document.getElementById("context-label").textContent =
    `Context: ${tokensUsed.toLocaleString()} / ${contextLength.toLocaleString()} tokens`;
  fill.style.width = pct + "%";
  fill.classList.remove("warn", "danger");
  if (pct >= 90) fill.classList.add("danger");
  else if (pct >= 70) fill.classList.add("warn");
}

// ── Message rendering ──────────────────────────────────────────────────────────

function scrollToBottom() {
  const m = document.getElementById("messages");
  m.scrollTop = m.scrollHeight;
}

function addMessage(role, content = "", isNew = true) {
  const messages = document.getElementById("messages");
  const div = document.createElement("div");
  div.className = `message ${role}`;
  if (role === "assistant" && isNew) div.classList.add("thinking");

  const label = document.createElement("div");
  label.className = "label";
  label.textContent = role === "user" ? "You" : "AI";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = content;

  div.appendChild(label);
  div.appendChild(bubble);
  messages.appendChild(div);
  scrollToBottom();
  return { div, bubble };
}

function addTokenStats(parentDiv, stats) {
  const bar = document.createElement("div");
  bar.className = "token-stats";
  bar.innerHTML = `
    <div class="stat-chip">Prompt <span>${stats.prompt_tokens} tok</span></div>
    <div class="stat-chip">Response <span>${stats.response_tokens} tok</span></div>
    <div class="stat-chip">Speed <span>${stats.tokens_per_sec} tok/s</span></div>
    <div class="stat-chip">Time <span>${stats.elapsed_ms}ms</span></div>
  `;
  parentDiv.appendChild(bar);
}

// ── Chat ───────────────────────────────────────────────────────────────────────

async function sendMessage(text) {
  if (!currentModel) return alert("No model selected.");

  // Auto-title thread from first message
  if (history.length === 0) {
    const title = text.length > 40 ? text.slice(0, 40) + "…" : text;
    document.getElementById("thread-title").textContent = title;
    const threads = getThreads();
    const idx = threads.findIndex((t) => t.id === activeThreadId);
    if (idx !== -1) {
      threads[idx].title = title;
      saveThreads(threads);
    }
    renderThreadList();
  }

  addMessage("user", text);
  messageLog.push({ role: "user", content: text });

  const { div: assistantDiv, bubble } = addMessage("assistant");
  const sendBtn = document.getElementById("send-btn");
  sendBtn.disabled = true;

  let fullResponse = "";
  let finalStats = null;

  try {
    const res = await fetch(`${API}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: currentModel,
        message: text,
        history,
        system_prompt: document.getElementById("system-prompt").value.trim(),
        options: getOptions(),
      }),
    });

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
        if (data.type === "token") {
          fullResponse += data.content;
          bubble.textContent = fullResponse;
          scrollToBottom();
        } else if (data.type === "stats") {
          finalStats = data;
          assistantDiv.classList.remove("thinking");
          addTokenStats(assistantDiv, data);
          totalTokensUsed += data.prompt_tokens + data.response_tokens;
          updateContextBar(totalTokensUsed);
        }
      }
    }

    assistantDiv.classList.remove("thinking");
    history.push({ role: "user", content: text });
    history.push({ role: "assistant", content: fullResponse });
    messageLog.push({ role: "assistant", content: fullResponse, stats: finalStats });
    saveActiveThread();
  } catch {
    bubble.textContent = "Error: could not reach backend.";
    assistantDiv.classList.remove("thinking");
    messageLog.pop();
  } finally {
    sendBtn.disabled = false;
  }
}

// ── Model manager ─────────────────────────────────────────────────────────────

function formatBytes(bytes) {
  if (!bytes) return "";
  const gb = bytes / 1e9;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / 1e6).toFixed(0)} MB`;
}

async function renderInstalledModels() {
  const container = document.getElementById("installed-models");
  container.innerHTML = '<div class="no-models">Loading...</div>';
  try {
    const res = await fetch(`${API}/models`);
    const data = await res.json();
    if (!data.models || data.models.length === 0) {
      container.innerHTML = '<div class="no-models">No models installed yet.</div>';
      return;
    }
    container.innerHTML = "";
    for (const name of data.models) {
      const row = document.createElement("div");
      row.className = "model-row";
      row.dataset.name = name;
      row.innerHTML = `
        <div class="model-row-info">
          <div class="model-row-name">${escapeHtml(name)}</div>
        </div>
        <button class="model-row-delete" data-name="${escapeHtml(name)}">Delete</button>
      `;
      row.querySelector(".model-row-delete").addEventListener("click", async () => {
        if (!confirm(`Delete ${name}?`)) return;
        await fetch(`${API}/models/${encodeURIComponent(name)}`, { method: "DELETE" });
        await renderInstalledModels();
        await loadModels();
      });
      container.appendChild(row);
    }
  } catch {
    container.innerHTML = '<div class="no-models">Could not reach backend.</div>';
  }
}

async function pullModel(name) {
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
    const res = await fetch(`${API}/models/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });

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
          await loadModels();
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

// Modal open/close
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
  if (!name) return;
  pullModel(name);
});

document.getElementById("pull-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("pull-btn").click();
});

// ── Form ───────────────────────────────────────────────────────────────────────

document.getElementById("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  sendMessage(text);
});

document.getElementById("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    document.getElementById("chat-form").dispatchEvent(new Event("submit"));
  }
});

// ── Init ───────────────────────────────────────────────────────────────────────

async function init() {
  restoreSettings();
  await loadModels();

  const threads = getThreads();
  const savedId = getActiveId();
  const target = threads.find((t) => t.id === savedId) || threads[0];

  if (target) {
    loadThread(target.id);
  } else {
    const fresh = createThread();
    loadThread(fresh.id);
  }
}

init();
