import { state } from "./state.js";
import { getThreads, saveThreads, getActiveId, setActiveId } from "./storage.js";
import { addMessage, addTokenStats, updateContextBar, setThreadTitle, clearMessages, escapeHtml } from "./ui.js";
import { fetchModelInfo } from "./api.js";

export function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function createThread() {
  const thread = {
    id: generateId(),
    title: "New Chat",
    model: state.currentModel,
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

export function saveActiveThread() {
  if (!state.activeThreadId) return;
  const threads = getThreads();
  const idx = threads.findIndex((t) => t.id === state.activeThreadId);
  if (idx === -1) return;
  threads[idx] = {
    ...threads[idx],
    model: state.currentModel,
    history: state.history,
    messageLog: state.messageLog,
    totalTokensUsed: state.totalTokensUsed,
  };
  saveThreads(threads);
}

export function clearSession() {
  state.history = [];
  state.messageLog = [];
  state.totalTokensUsed = 0;
  clearMessages();
  updateContextBar(0);
}

export function deleteThread(id) {
  let threads = getThreads().filter((t) => t.id !== id);
  saveThreads(threads);
  if (state.activeThreadId === id) {
    const next = threads[0] || createThread();
    loadThread(next.id);
  }
  renderThreadList();
}

export async function loadThread(id) {
  const thread = getThreads().find((t) => t.id === id);
  if (!thread) return;

  state.activeThreadId = id;
  state.history = thread.history || [];
  state.messageLog = thread.messageLog || [];
  state.totalTokensUsed = thread.totalTokensUsed || 0;
  setActiveId(id);

  // Restore model selection
  const select = document.getElementById("model-select");
  if (thread.model && select.querySelector(`option[value="${thread.model}"]`)) {
    select.value = thread.model;
    state.currentModel = thread.model;
    const info = await fetchModelInfo(thread.model).catch(() => ({ context_length: 4096 }));
    state.contextLength = info.context_length || 4096;
  }

  setThreadTitle(thread.title);
  clearMessages();
  for (const msg of state.messageLog) {
    const { div } = addMessage(msg.role, msg.content, false);
    if (msg.stats) addTokenStats(div, msg.stats);
  }
  updateContextBar(state.totalTokensUsed);
  renderThreadList();
}

export function renderThreadList() {
  const list = document.getElementById("thread-list");
  const threads = getThreads();
  list.innerHTML = "";

  if (threads.length === 0) {
    list.innerHTML = '<div style="font-size:0.75rem;color:#333;padding:12px 10px;">No chats yet</div>';
    return;
  }

  for (const thread of threads) {
    const item = document.createElement("div");
    item.className = "thread-item" + (thread.id === state.activeThreadId ? " active" : "");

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
      if (thread.id !== state.activeThreadId) loadThread(thread.id);
    });

    item.querySelector(".thread-delete").addEventListener("click", (e) => {
      e.stopPropagation();
      if (confirm(`Delete "${thread.title}"?`)) deleteThread(thread.id);
    });

    list.appendChild(item);
  }
}
