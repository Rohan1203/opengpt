const KEYS = {
  THREADS: "threads",
  ACTIVE_ID: "active_thread_id",
  SETTINGS: "settings",
};

export function getThreads() {
  return JSON.parse(localStorage.getItem(KEYS.THREADS) || "[]");
}

export function saveThreads(threads) {
  localStorage.setItem(KEYS.THREADS, JSON.stringify(threads));
}

export function getActiveId() {
  return localStorage.getItem(KEYS.ACTIVE_ID);
}

export function setActiveId(id) {
  localStorage.setItem(KEYS.ACTIVE_ID, id);
}

export function getSettings() {
  return JSON.parse(localStorage.getItem(KEYS.SETTINGS) || "{}");
}

export function saveSettings(settings) {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}
