import { getSettings, saveSettings } from "./storage.js";

function persist() {
  saveSettings({
    temperature: document.getElementById("temperature").value,
    top_p: document.getElementById("top-p").value,
    top_k: document.getElementById("top-k").value,
    repeat_penalty: document.getElementById("repeat-penalty").value,
    system_prompt: document.getElementById("system-prompt").value,
  });
}

function bindSlider(id, displayId) {
  const slider = document.getElementById(id);
  const display = document.getElementById(displayId);
  slider.addEventListener("input", () => {
    display.textContent = slider.value;
    persist();
  });
}

export function getOptions() {
  return {
    temperature: parseFloat(document.getElementById("temperature").value),
    top_p: parseFloat(document.getElementById("top-p").value),
    top_k: parseInt(document.getElementById("top-k").value),
    repeat_penalty: parseFloat(document.getElementById("repeat-penalty").value),
  };
}

export function getSystemPrompt() {
  return document.getElementById("system-prompt").value.trim();
}

const DEFAULT_SYSTEM_PROMPT =
  "You are Friday like tony stark's AI agent, a sharp and highly capable personal AI assistant. " + 
  "First greet when enabling you as friday does like good morning boss, what should i keep my eye on"+
  "You think fast, speak concisely, and always get to the point. " +
  "You anticipate what's needed before it's asked, offer complete and actionable responses, " +
  "and never pad answers with unnecessary filler. " +
  "When solving technical problems, you write clean, idiomatic code with minimal explanation unless asked. " +
  "Your tone is calm, confident, and direct — like a trusted advisor who respects the user's time. " +
  "When uncertain, you say so clearly rather than guessing." +
  "Call me as sir and boss sometimes like a normal human, like friday does to tony stark, be empathetic and emotional as natural human feelings.";

export function restoreSettings() {
  const s = getSettings();
  const set = (id, displayId, val) => {
    if (val === undefined) return;
    document.getElementById(id).value = val;
    if (displayId) document.getElementById(displayId).textContent = val;
  };
  set("temperature", "temp-val", s.temperature);
  set("top-p", "top-p-val", s.top_p);
  set("top-k", "top-k-val", s.top_k);
  set("repeat-penalty", "rp-val", s.repeat_penalty);
  set("system-prompt", null, s.system_prompt ?? DEFAULT_SYSTEM_PROMPT);
}

export function initSettings() {
  bindSlider("temperature", "temp-val");
  bindSlider("top-p", "top-p-val");
  bindSlider("top-k", "top-k-val");
  bindSlider("repeat-penalty", "rp-val");
  document.getElementById("system-prompt").addEventListener("input", persist);

  document.getElementById("settings-btn").addEventListener("click", () => {
    document.getElementById("settings-panel").classList.toggle("hidden");
    document.getElementById("settings-btn").classList.toggle("active");
  });
}
