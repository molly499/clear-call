/* ── ClearCall · app.js ────────────────────────────────────────────────── */

const $ = id => document.getElementById(id);

// ── State ──────────────────────────────────────────────────────────────────
let isWaiting = false;
let sessionActive = false;

// ── Screen switching ────────────────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  $(id).classList.add("active");
}

// ── Landing ─────────────────────────────────────────────────────────────────
$("start-btn").addEventListener("click", startSession);

$("decision-input").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.metaKey) startSession();
});

async function startSession() {
  const decision = $("decision-input").value.trim();
  if (!decision) {
    shakeElement($("decision-input"));
    return;
  }

  $("start-btn").disabled = true;
  $("start-btn").innerHTML = `<span>Analysing…</span>`;

  try {
    const res = await fetch("/api/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision })
    });
    const data = await res.json();
    if (data.error) { showError(data.error); return; }

    showScreen("analysis");
    sessionActive = true;
    $("messages").innerHTML = "";

    updateProgress(data.progress, data.stage_label, data.stage);
    appendMessage("ai", data.response);

  } catch (err) {
    showError("Something went wrong. Please try again.");
  } finally {
    $("start-btn").disabled = false;
    $("start-btn").innerHTML = `<span>Begin Analysis</span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M5 12h14M12 5l7 7-7 7"/>
      </svg>`;
  }
}

// ── Chat ─────────────────────────────────────────────────────────────────────
$("send-btn").addEventListener("click", sendMessage);

$("chat-input").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// Auto-resize textarea
$("chat-input").addEventListener("input", function () {
  this.style.height = "auto";
  this.style.height = Math.min(this.scrollHeight, 120) + "px";
});

async function sendMessage() {
  if (isWaiting) return;
  const msg = $("chat-input").value.trim();
  if (!msg) return;

  $("chat-input").value = "";
  $("chat-input").style.height = "auto";
  appendMessage("user", msg);

  isWaiting = true;
  setSendDisabled(true);
  const typingEl = showTyping();

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: msg })
    });
    const data = await res.json();
    if (data.error) { showError(data.error); return; }

    removeTyping(typingEl);
    updateProgress(data.progress, data.stage_label, data.stage);

    const isVerdict = data.is_final || data.stage === "verdict";
    appendMessage("ai", data.response, isVerdict);

    if (isVerdict) {
      showVerdictEnd();
    }

  } catch (err) {
    removeTyping(typingEl);
    showError("Network error — please try again.");
  } finally {
    isWaiting = false;
    if (!isVerdictDone()) setSendDisabled(false);
  }
}

// ── DOM helpers ──────────────────────────────────────────────────────────────
function appendMessage(role, text, isVerdict = false) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}${isVerdict ? " verdict" : ""}`;

  const sender = document.createElement("div");
  sender.className = "msg-sender";
  sender.textContent = role === "user" ? "You" : "ClearCall";

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  bubble.textContent = text;

  wrap.appendChild(sender);
  wrap.appendChild(bubble);
  $("messages").appendChild(wrap);
  scrollToBottom();
}

function showTyping() {
  const wrap = document.createElement("div");
  wrap.className = "msg ai typing-wrap";

  const sender = document.createElement("div");
  sender.className = "msg-sender";
  sender.textContent = "ClearCall";

  const indicator = document.createElement("div");
  indicator.className = "typing-indicator";
  indicator.innerHTML = `
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>`;

  wrap.appendChild(sender);
  wrap.appendChild(indicator);
  $("messages").appendChild(wrap);
  scrollToBottom();
  return wrap;
}

function removeTyping(el) {
  if (el && el.parentNode) el.parentNode.removeChild(el);
}

function scrollToBottom() {
  const msgs = $("messages");
  msgs.scrollTop = msgs.scrollHeight;
}

function setSendDisabled(disabled) {
  $("send-btn").disabled = disabled;
  $("chat-input").disabled = disabled;
}

// ── Progress ─────────────────────────────────────────────────────────────────
const STAGE_ORDER = ["intake", "values", "bias_scan", "stress_test", "verdict"];

function updateProgress(pct, label, stage) {
  $("progress-fill").style.width = pct + "%";
  $("progress-label").textContent = pct + "% complete";
  $("stage-badge").textContent = label;

  // Update sidebar stage items
  const stageIdx = STAGE_ORDER.indexOf(stage);
  document.querySelectorAll(".stage-item").forEach((el, i) => {
    el.classList.remove("active", "done");
    if (i < stageIdx) el.classList.add("done");
    else if (i === stageIdx) el.classList.add("active");
  });
}

// ── Verdict end state ─────────────────────────────────────────────────────────
let verdictDone = false;

function isVerdictDone() { return verdictDone; }

function showVerdictEnd() {
  verdictDone = true;
  const inputRow = $("input-row");
  inputRow.classList.add("done");

  const note = document.createElement("div");
  note.className = "done-note";
  note.textContent = "✦ Your analysis is complete. Start over to explore a new decision.";
  inputRow.parentNode.insertBefore(note, inputRow.nextSibling);
}

// ── Restart ───────────────────────────────────────────────────────────────────
$("restart-btn").addEventListener("click", async () => {
  verdictDone = false;
  sessionActive = false;

  await fetch("/api/reset", { method: "POST" }).catch(() => {});

  // Reset UI
  $("messages").innerHTML = "";
  $("chat-input").value = "";
  $("chat-input").style.height = "auto";
  $("decision-input").value = "";
  $("input-row").classList.remove("done");

  // Remove done note if present
  const note = document.querySelector(".done-note");
  if (note) note.remove();

  // Reset progress
  $("progress-fill").style.width = "20%";
  $("progress-label").textContent = "0% complete";
  $("stage-badge").textContent = "Understanding Your Decision";

  document.querySelectorAll(".stage-item").forEach((el, i) => {
    el.classList.remove("active", "done");
    if (i === 0) el.classList.add("active");
  });

  setSendDisabled(false);
  showScreen("landing");
  $("decision-input").focus();
});

// ── Error toast ───────────────────────────────────────────────────────────────
function showError(msg) {
  const existing = document.querySelector(".error-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.className = "error-toast";
  toast.textContent = msg;
  document.body.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("visible"));
  setTimeout(() => {
    toast.classList.remove("visible");
    setTimeout(() => toast.remove(), 400);
  }, 3500);
}

// ── Shake animation helper ────────────────────────────────────────────────────
function shakeElement(el) {
  el.classList.add("shake");
  el.addEventListener("animationend", () => el.classList.remove("shake"), { once: true });
}

// ── Init ──────────────────────────────────────────────────────────────────────
$("decision-input").focus();
