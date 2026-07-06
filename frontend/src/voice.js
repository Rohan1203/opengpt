export function initVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById("mic-btn");

  if (!SpeechRecognition) {
    micBtn.style.display = "none";
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = "en-US";

  const input = document.getElementById("input");
  let recording = false;
  let baseText = "";

  recognition.onresult = (event) => {
    let interim = "";
    let final = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) {
        final += event.results[i][0].transcript;
      } else {
        interim += event.results[i][0].transcript;
      }
    }
    input.value = baseText + final + interim;
    if (final) baseText = baseText + final;
  };

  recognition.onend = () => {
    recording = false;
    micBtn.classList.remove("recording");
  };

  recognition.onerror = () => {
    recording = false;
    micBtn.classList.remove("recording");
  };

  micBtn.addEventListener("click", () => {
    if (recording) {
      recognition.stop();
    } else {
      baseText = input.value;
      try {
        recognition.start();
        recording = true;
        micBtn.classList.add("recording");
      } catch {
        // recognition already active
      }
    }
  });
}
