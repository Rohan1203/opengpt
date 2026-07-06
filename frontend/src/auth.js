const BASE = window.location.port === "8000" ? "http://localhost:8000" : "/api";

export const authState = {
  key: null,
  role: null,
  name: null,
};

export function isAdmin() {
  return authState.role === "admin";
}

export function getAuthHeaders() {
  return authState.key ? { Authorization: `Bearer ${authState.key}` } : {};
}

export async function validateKey(key) {
  try {
    const res = await fetch(`${BASE}/auth/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (!res.ok) return null;
    return res.json(); // { valid, role, name }
  } catch {
    return null;
  }
}

export async function initAuth() {
  const stored = localStorage.getItem("access_key");
  if (stored) {
    const data = await validateKey(stored);
    if (data?.valid) {
      authState.key = stored;
      authState.role = data.role;
      authState.name = data.name;
      return true;
    }
    localStorage.removeItem("access_key");
  }
  return false;
}

export function logout() {
  localStorage.removeItem("access_key");
  location.reload();
}

// ── Auth overlay ───────────────────────────────────────────────────────────────

export function showAuthOverlay() {
  document.getElementById("auth-overlay").classList.remove("hidden");
}

export function hideAuthOverlay() {
  document.getElementById("auth-overlay").classList.add("hidden");
}

export function initAuthOverlay(onSuccess) {
  const input = document.getElementById("auth-key-input");
  const btn = document.getElementById("auth-submit-btn");
  const error = document.getElementById("auth-error");

  async function attempt() {
    const key = input.value.trim();
    if (!key) return;
    btn.disabled = true;
    btn.textContent = "Validating...";
    error.classList.add("hidden");

    const data = await validateKey(key);
    if (data?.valid) {
      localStorage.setItem("access_key", key);
      authState.key = key;
      authState.role = data.role;
      authState.name = data.name;
      hideAuthOverlay();
      onSuccess();
    } else {
      error.classList.remove("hidden");
      input.value = "";
      input.focus();
    }
    btn.disabled = false;
    btn.textContent = "Continue";
  }

  btn.addEventListener("click", attempt);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") attempt(); });
}

// ── User badge ─────────────────────────────────────────────────────────────────

export function renderUserBadge() {
  const badge = document.getElementById("user-role-badge");
  badge.textContent = authState.role;
  badge.className = "role-badge " + (authState.role === "admin" ? "role-admin" : "role-user");

  // Show admin-only buttons
  document.querySelectorAll(".admin-only").forEach((el) => {
    el.classList.toggle("hidden", !isAdmin());
  });

  document.getElementById("logout-btn").addEventListener("click", logout);
}
