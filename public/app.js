const messagesEl = document.getElementById("messages");
const welcomeEl = document.getElementById("welcome");
const promptEl = document.getElementById("prompt");
const sendBtn = document.getElementById("send");
const form = document.getElementById("composer");
let history = [];

function addMessage(role, content, isError=false) {
  welcomeEl.hidden = true;
  const row = document.createElement("div");
  row.className = `message ${role}`;
  if (role === "assistant") {
    const avatar = document.createElement("div");
    avatar.className = "avatar"; avatar.textContent = "✦";
    row.appendChild(avatar);
  }
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (isError) bubble.style.borderColor = "#8e4654";
  // Render plain text safely; code fences are displayed as code blocks.
  renderTextWithCode(bubble, content);
  row.appendChild(bubble);
  messagesEl.appendChild(row);
  row.scrollIntoView({ behavior: "smooth", block: "end" });
  return row;
}

function renderTextWithCode(container, text) {
  const parts = text.split(/```(?:luau|lua)?\s*\n?([\s\S]*?)```/gi);
  for (let i=0;i<parts.length;i++) {
    if (i % 2 === 0) {
      if (parts[i]) {
        const p = document.createElement("div");
        p.textContent = parts[i];
        container.appendChild(p);
      }
    } else {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = parts[i].trim();
      pre.appendChild(code);
      container.appendChild(pre);
      const copy = document.createElement("button");
      copy.className = "copy-code"; copy.textContent = "Salin kode";
      copy.addEventListener("click", async () => {
        await navigator.clipboard.writeText(parts[i].trim());
        copy.textContent = "Tersalin ✓";
        setTimeout(() => copy.textContent = "Salin kode", 1400);
      });
      container.appendChild(copy);
    }
  }
}

async function sendMessage(text) {
  const content = text.trim();
  if (!content) return;
  addMessage("user", content);
  history.push({ role: "user", content });
  promptEl.value = "";
  promptEl.style.height = "auto";
  sendBtn.disabled = true;
  const pending = addMessage("assistant", "Sedang berpikir…");
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Permintaan gagal.");
    pending.remove();
    addMessage("assistant", data.reply);
    history.push({ role: "assistant", content: data.reply });
  } catch (err) {
    pending.remove();
    addMessage("assistant", `Maaf, ada kendala: ${err.message}`, true);
    history.pop();
  } finally {
    sendBtn.disabled = false;
    promptEl.focus();
  }
}
form.addEventListener("submit", e => { e.preventDefault(); sendMessage(promptEl.value); });
promptEl.addEventListener("input", () => {
  promptEl.style.height = "auto";
  promptEl.style.height = `${Math.min(promptEl.scrollHeight,150)}px`;
});
promptEl.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
});
document.querySelectorAll(".suggestion").forEach(btn => btn.addEventListener("click", () => sendMessage(btn.textContent)));
document.getElementById("newChat").addEventListener("click", () => {
  history = []; messagesEl.replaceChildren(); welcomeEl.hidden = false; promptEl.focus();
});
