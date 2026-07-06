const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

let active = false;
let listening = false;
let speaking = false;
let recognition = null;
let sendFn = null;

let speechQueue = [];
let sentenceBuffer = "";
let isSpeakingQueued = false;

// ── Helpers ─────────────────────────────────────────────────────────────────────

function stripMarkdown(text) {
  return text
    .replace(/```[\s\S]*?```/g, ". code block. ")
    .replace(/`[^`]+`/g, "")
    .replace(/#{1,6}\s+/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s*[-*+>\d.]\s*/gm, "")
    .replace(/\n+/g, " ")
    .trim();
}

function getVoice() {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.name === "Google US English") ||
    voices.find((v) => v.name === "Samantha") ||
    voices.find((v) => v.name.includes("Daniel")) ||
    voices.find((v) => v.lang.startsWith("en") && !v.localService) ||
    voices.find((v) => v.lang.startsWith("en")) ||
    voices[0]
  );
}

function setStatus(text, state) {
  const dot = document.getElementById("voice-status-dot");
  const label = document.getElementById("voice-status-text");
  if (dot) dot.className = "voice-dot " + state;
  if (label) label.textContent = text;

  const overlay = document.getElementById("voice-overlay");
  const overlayLabel = document.getElementById("voice-overlay-label");
  if (overlay) {
    overlay.className = overlay.className.replace(/\bstate-\S+/g, "").trim() + " state-" + state;
  }
  if (overlayLabel) overlayLabel.textContent = text;
}

const EXIT_PHRASES = [
  "switch to text mode", "text mode", "exit voice mode", "stop voice mode",
  "turn off voice", "disable voice", "go to text", "close voice mode",
  "voice mode off", "stop listening",
];

function isExitCommand(text) {
  const t = text.toLowerCase().trim().replace(/[.,!?]$/, "");
  return EXIT_PHRASES.some((p) => t === p || t.includes(p));
}

function getGreeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "Good morning, Boss.";
  if (h >= 12 && h < 17) return "Good afternoon, Boss.";
  if (h >= 17 && h < 21) return "Good evening, Boss.";
  return "Good night, Boss.";
}

// ── Core actions ─────────────────────────────────────────────────────────────────

function startListening() {
  if (!active || listening || speaking || !recognition) return;
  document.getElementById("input").value = "";
  try {
    recognition.start();
    listening = true;
    setStatus("Friday is listening...", "listening");
  } catch {
    // already running
  }
}

function stopListening() {
  if (!listening || !recognition) return;
  try { recognition.stop(); } catch {}
}

function enqueueSentence(text) {
  const clean = stripMarkdown(text.trim());
  if (!clean) return;
  speechQueue.push(clean);
  if (!isSpeakingQueued) processQueue();
}

function processQueue() {
  if (!active || speechQueue.length === 0) {
    isSpeakingQueued = false;
    speaking = false;
    if (active) startListening();
    return;
  }

  isSpeakingQueued = true;
  speaking = true;
  stopListening();
  setStatus("Friday is speaking...", "speaking");

  const text = speechQueue.shift();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = getVoice();
  utterance.rate = 1.05;
  utterance.pitch = 0.95;
  utterance.volume = 1;

  utterance.onend = () => {
    if (speechQueue.length > 0) {
      processQueue();
    } else {
      isSpeakingQueued = false;
      speaking = false;
      if (active) startListening();
    }
  };
  utterance.onerror = () => {
    isSpeakingQueued = false;
    speaking = false;
    if (active) startListening();
  };

  window.speechSynthesis.speak(utterance);
}

// Called per token while response is streaming
export function speakStreamChunk(chunk) {
  if (!active || !window.speechSynthesis) return;
  sentenceBuffer += chunk;

  // Split on sentence-ending punctuation followed by whitespace
  const parts = sentenceBuffer.split(/(?<=[.!?])\s+/);

  // All parts except the last are complete sentences — enqueue them
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i].trim()) enqueueSentence(parts[i]);
  }
  sentenceBuffer = parts[parts.length - 1];
}

// Called when streaming ends — flush any remaining buffered text
export function flushSpeechBuffer() {
  if (!active || !window.speechSynthesis) return;
  const remaining = sentenceBuffer.trim();
  sentenceBuffer = "";
  if (remaining) enqueueSentence(remaining);
}

// Fallback: speak a complete response at once (used for aborted/error cases)
export function speakResponse(text) {
  if (!active || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  speechQueue = [];
  isSpeakingQueued = false;
  sentenceBuffer = "";

  const clean = stripMarkdown(text);
  if (!clean) { startListening(); return; }

  speaking = true;
  setStatus("Friday is speaking...", "speaking");

  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.voice = getVoice();
  utterance.rate = 1.05;
  utterance.pitch = 0.95;
  utterance.volume = 1;

  utterance.onend = () => {
    speaking = false;
    if (active) startListening();
  };
  utterance.onerror = () => {
    speaking = false;
    if (active) startListening();
  };

  window.speechSynthesis.speak(utterance);
}

export function isVoiceModeActive() { return active; }

// ── Enter / Exit ─────────────────────────────────────────────────────────────────

function enter() {
  active = true;
  // Request mic only when entering voice mode
  navigator.mediaDevices?.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  }).catch(() => {});
  document.getElementById("voice-mode-bar").classList.remove("hidden");
  document.getElementById("voice-mode-btn").classList.add("active");

  // Show overlay
  const overlay = document.getElementById("voice-overlay");
  overlay.classList.remove("hidden");

  // Fade in greeting
  const greetingEl = document.getElementById("voice-greeting");
  const greeting = getGreeting();
  greetingEl.textContent = greeting;
  setTimeout(() => greetingEl.classList.add("visible"), 50);

  // Speak greeting then start listening
  if (window.speechSynthesis) {
    speaking = true;
    setStatus("Friday is speaking...", "speaking");
    const utterance = new SpeechSynthesisUtterance(greeting);
    utterance.voice = getVoice();
    utterance.rate = 1.0;
    utterance.pitch = 0.95;
    utterance.volume = 1;
    utterance.onend = () => { speaking = false; if (active) startListening(); };
    utterance.onerror = () => { speaking = false; if (active) startListening(); };
    window.speechSynthesis.speak(utterance);
  } else {
    startListening();
  }
}

function exit() {
  active = false;
  listening = false;
  speaking = false;
  speechQueue = [];
  sentenceBuffer = "";
  isSpeakingQueued = false;
  window.speechSynthesis.cancel();
  try { recognition?.stop(); } catch {}
  document.getElementById("voice-mode-bar").classList.add("hidden");
  document.getElementById("voice-mode-btn").classList.remove("active");

  // Hide overlay and reset greeting
  const overlay = document.getElementById("voice-overlay");
  overlay.classList.add("hidden");
  const greetingEl = document.getElementById("voice-greeting");
  greetingEl.classList.remove("visible");

  setStatus("Friday is listening...", "idle");
}

// ── Init ─────────────────────────────────────────────────────────────────────────

export function initVoiceMode(send) {
  if (!SpeechRecognition || !window.speechSynthesis) {
    document.getElementById("voice-mode-btn").style.display = "none";
    return;
  }

  sendFn = send;

  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = "en-US";

  const input = document.getElementById("input");
  let accumulated = "";

  recognition.onresult = (event) => {
    let interim = "";
    let final = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) final += event.results[i][0].transcript;
      else interim += event.results[i][0].transcript;
    }
    input.value = accumulated + final + interim;
    if (final) accumulated += final;
  };

  recognition.onend = () => {
    listening = false;
    const text = accumulated.trim();
    accumulated = "";

    if (active && text) {
      // Check for voice-exit commands before sending to AI
      if (isExitCommand(text)) {
        input.value = "";
        exit();
        return;
      }
      // Barge-in: cancel AI speech and send user's message
      window.speechSynthesis.cancel();
      speechQueue = [];
      sentenceBuffer = "";
      isSpeakingQueued = false;
      speaking = false;
      input.value = "";
      setStatus("Thinking...", "idle");
      sendFn(text);
    } else if (active && !speaking) {
      setTimeout(startListening, 600);
    }
  };

  recognition.onerror = (e) => {
    listening = false;
    accumulated = "";
    if (active && !speaking) setTimeout(startListening, 600);
  };

  // Eagerly load voices (Chrome loads them async)
  window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();

  document.getElementById("voice-mode-btn").addEventListener("click", () => {
    active ? exit() : enter();
  });
  document.getElementById("voice-mode-exit").addEventListener("click", exit);
  document.getElementById("voice-overlay-exit").addEventListener("click", exit);

  // Tap orb to interrupt AI speech and start listening immediately
  document.getElementById("voice-orb").addEventListener("click", () => {
    if (!active || !speaking) return;
    window.speechSynthesis.cancel();
    speechQueue = [];
    sentenceBuffer = "";
    isSpeakingQueued = false;
    speaking = false;
    startListening();
  });
}
