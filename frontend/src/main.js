import { state } from "./state.js";
import { getThreads, getActiveId } from "./storage.js";
import { restoreSettings, initSettings } from "./settings.js";
import { loadModels, initModelManager } from "./models.js";
import { createThread, loadThread, clearSession, saveActiveThread } from "./threads.js";
import { sendMessage } from "./chat.js";
import { fetchModelInfo } from "./api.js";
import { updateContextBar } from "./ui.js";
import { initAuth, initAuthOverlay, showAuthOverlay, renderUserBadge, isAdmin } from "./auth.js";
import { initKeysManager } from "./keys.js";
import { initVoice } from "./voice.js";
import { initVoiceMode } from "./voice-mode.js";

async function startApp() {
  restoreSettings();
  initSettings();
  initModelManager();

  // Only init keys manager if user is admin
  if (isAdmin()) {
    initKeysManager();
  }

  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");

  // Collapse sidebar by default on mobile
  if (window.innerWidth <= 640) {
    sidebar.classList.add("collapsed");
  }

  function setSidebar(collapsed) {
    sidebar.classList.toggle("collapsed", collapsed);
    if (window.innerWidth <= 640) {
      backdrop.classList.toggle("active", !collapsed);
    }
  }

  // Sidebar toggle
  document.getElementById("sidebar-toggle").addEventListener("click", () => {
    setSidebar(!sidebar.classList.contains("collapsed"));
  });

  // Tap backdrop to close sidebar
  backdrop.addEventListener("click", () => setSidebar(true));

  // New chat button
  document.getElementById("new-chat-btn").addEventListener("click", () => {
    saveActiveThread();
    const thread = createThread();
    loadThread(thread.id);
  });

  // Load models; on model switch clear current session
  await loadModels(async () => {
    clearSession();
    const info = await fetchModelInfo(state.currentModel).catch(() => ({ context_length: 4096 }));
    state.contextLength = info.context_length || 4096;
    updateContextBar(0);
  });

  // Restore last active thread
  const threads = getThreads();
  const savedId = getActiveId();
  const target = threads.find((t) => t.id === savedId) || threads[0];

  if (target) {
    await loadThread(target.id);
  } else {
    const fresh = createThread();
    await loadThread(fresh.id);
  }

  renderUserBadge();
  initVoice();
  initVoiceMode(sendMessage);
  document.getElementById("app-loading").classList.add("hidden");
  document.getElementById("layout").classList.remove("hidden");
}

async function init() {
  const authenticated = await initAuth();

  if (authenticated) {
    await startApp();
  } else {
    document.getElementById("app-loading").classList.add("hidden");
    showAuthOverlay();
    initAuthOverlay(startApp);
  }
}

// Chat form
document.getElementById("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  input.blur();
  sendMessage(text);
});

document.getElementById("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    document.getElementById("chat-form").dispatchEvent(new Event("submit"));
  }
});

init();
