import { state } from "./state.js";
import { getThreads, saveThreads } from "./storage.js";
import { sendChat } from "./api.js";
import { addMessage, addTokenStats, updateContextBar, scrollToBottom } from "./ui.js";
import { saveActiveThread, renderThreadList } from "./threads.js";
import { getOptions, getSystemPrompt } from "./settings.js";
import { isVoiceModeActive, speakResponse, speakStreamChunk, flushSpeechBuffer } from "./voice-mode.js";

export async function sendMessage(text) {
  if (!state.currentModel) return alert("No model selected.");

  // Auto-title thread from first user message
  if (state.history.length === 0) {
    const title = text.length > 40 ? text.slice(0, 40) + "…" : text;
    document.getElementById("thread-title").textContent = title;
    const threads = getThreads();
    const idx = threads.findIndex((t) => t.id === state.activeThreadId);
    if (idx !== -1) {
      threads[idx].title = title;
      saveThreads(threads);
    }
    renderThreadList();
  }

  addMessage("user", text);
  state.messageLog.push({ role: "user", content: text });

  const { div: assistantDiv, bubble } = addMessage("assistant");
  const sendBtn = document.getElementById("send-btn");

  // Switch Send → Stop
  const controller = new AbortController();
  sendBtn.textContent = "■ Stop";
  sendBtn.type = "button";
  sendBtn.classList.add("stop-mode");
  const stopHandler = () => controller.abort();
  sendBtn.addEventListener("click", stopHandler, { once: true });

  let fullResponse = "";
  let finalStats = null;

  try {
    const res = await sendChat(
      {
        model: state.currentModel,
        message: text,
        history: state.history,
        system_prompt: getSystemPrompt(),
        options: getOptions(),
      },
      controller.signal,
    );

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
          if (isVoiceModeActive()) speakStreamChunk(data.content);
        } else if (data.type === "stats") {
          finalStats = data;
          assistantDiv.classList.remove("thinking");
          addTokenStats(assistantDiv, data);
          state.totalTokensUsed += data.prompt_tokens + data.response_tokens;
          updateContextBar(state.totalTokensUsed);
        }
      }
    }

    // Full response — save to history
    assistantDiv.classList.remove("thinking");
    state.history.push({ role: "user", content: text });
    state.history.push({ role: "assistant", content: fullResponse });
    state.messageLog.push({ role: "assistant", content: fullResponse, stats: finalStats });
    saveActiveThread();
    if (isVoiceModeActive()) flushSpeechBuffer();
  } catch (err) {
    assistantDiv.classList.remove("thinking");

    if (err.name === "AbortError") {
      // Save whatever was streamed so far
      if (fullResponse) {
        state.history.push({ role: "user", content: text });
        state.history.push({ role: "assistant", content: fullResponse });
        state.messageLog.push({ role: "assistant", content: fullResponse, stats: null });
        saveActiveThread();
        if (isVoiceModeActive()) speakResponse(fullResponse);
      } else {
        bubble.textContent = "[stopped]";
        state.messageLog.pop();
      }
    } else {
      bubble.textContent = "Error: could not reach backend.";
      state.messageLog.pop();
    }
  } finally {
    // Restore Send button
    sendBtn.removeEventListener("click", stopHandler);
    sendBtn.classList.remove("stop-mode");
    sendBtn.type = "submit";
    sendBtn.textContent = "Send";
    sendBtn.disabled = false;
  }
}
