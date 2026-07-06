import { state } from "./state.js";

export function scrollToBottom() {
  const el = document.getElementById("messages");
  el.scrollTop = el.scrollHeight;
}

export function setThreadTitle(title) {
  document.getElementById("thread-title").textContent = title;
}

export function updateContextBar(tokensUsed) {
  const pct = Math.min((tokensUsed / state.contextLength) * 100, 100);
  const fill = document.getElementById("context-fill");
  document.getElementById("context-label").textContent =
    `Context: ${tokensUsed.toLocaleString()} / ${state.contextLength.toLocaleString()} tokens`;
  fill.style.width = pct + "%";
  fill.classList.remove("warn", "danger");
  if (pct >= 90) fill.classList.add("danger");
  else if (pct >= 70) fill.classList.add("warn");
}

export function addMessage(role, content = "", isNew = true) {
  const container = document.getElementById("messages");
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
  container.appendChild(div);
  scrollToBottom();
  return { div, bubble };
}

export function addTokenStats(parentDiv, stats) {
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

export function clearMessages() {
  document.getElementById("messages").innerHTML = "";
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
