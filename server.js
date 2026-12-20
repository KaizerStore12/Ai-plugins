import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "64kb" }));
app.use(express.static(path.join(__dirname, "public")));

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Terlalu banyak permintaan. Coba lagi sebentar." }
});

function requirePluginToken(req, res, next) {
  const supplied = req.get("x-rustudio-plugin-token");
  if (req.get("x-rustudio-client") === "roblox-plugin") {
    if (!process.env.PLUGIN_ACCESS_TOKEN || supplied !== process.env.PLUGIN_ACCESS_TOKEN) {
      return res.status(401).json({ error: "Token plugin tidak valid atau belum diatur." });
    }
  } else if (supplied && supplied !== process.env.PLUGIN_ACCESS_TOKEN) {
    return res.status(401).json({ error: "Token plugin tidak valid." });
  }
  next();
}

const modelConfig = [
  { key: "analysis", env: "AGENTROUTER_MODEL_ANALYSIS", fallback: "gemini-4-karbon",
    role: "ANALISIS", instruction: "Analisis permintaan pengguna, pecah kebutuhan, dan sebutkan pendekatan Luau yang tepat. Jangan menulis jawaban final panjang." },
  { key: "coding", env: "AGENTROUTER_MODEL_CODING", fallback: "gemini-4-neon",
    role: "CODING", instruction: "Rancang solusi dan tulis contoh kode Roblox Luau yang benar. Sebutkan jenis Script dan lokasi penempatannya." },
  { key: "review", env: "AGENTROUTER_MODEL_REVIEW", fallback: "gemini-4-neon1",
    role: "REVIEW", instruction: "Tinjau permintaan dan solusi Luau dari sisi bug, keamanan, performa, dan praktik Roblox. Berikan koreksi yang diperlukan." }
];

async function callModel(model, messages, systemText) {
  const base = (process.env.AGENTROUTER_BASE_URL || "https://agentrouter.org/v1").replace(/\/+$/, "");
  const response = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.AGENTROUTER_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: systemText }, ...messages],
      temperature: 0.35,
      max_tokens: 1600,
      stream: false
    }),
    signal: AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message || data?.message || `HTTP ${response.status}`);
  }
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("Model tidak mengembalikan teks.");
  return content.trim();
}

app.post("/api/chat", limiter, requirePluginToken, async (req, res) => {
  const { messages } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
    return res.status(400).json({ error: "Format percakapan tidak valid." });
  }
  if (!process.env.AGENTROUTER_API_KEY) {
    return res.status(503).json({ error: "API key AgentRouter belum dipasang di server." });
  }

  const safeMessages = messages
    .filter(m => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string")
    .slice(-20)
    .map(m => ({ role: m.role, content: m.content.slice(0, 10000) }));
  const latestUser = [...safeMessages].reverse().find(m => m.role === "user")?.content;
  if (!latestUser) return res.status(400).json({ error: "Pesan pengguna tidak ditemukan." });

  try {
    // Three specialist models work in parallel.
    const specialistResults = await Promise.allSettled(modelConfig.map(async item => {
      const model = process.env[item.env] || item.fallback;
      const answer = await callModel(model, safeMessages, [
        "Kamu adalah salah satu spesialis RuStudio AI untuk pengembangan Roblox Luau.",
        "Jawab dalam bahasa Indonesia.",
        item.instruction,
        "Jangan mengaku telah menjalankan atau menguji kode."
      ].join(" "));
      return { key: item.key, role: item.role, model, answer };
    }));

    const successful = [];
    const failed = [];
    specialistResults.forEach((result, i) => {
      if (result.status === "fulfilled") successful.push(result.value);
      else failed.push({ role: modelConfig[i].role, error: result.reason?.message || "Gagal" });
    });

    if (successful.length === 0) {
      return res.status(502).json({
        error: "Semua model spesialis gagal. Periksa ID model, saldo/kuota, dan konfigurasi AgentRouter.",
        details: failed
      });
    }

    const synthesisModel = process.env.AGENTROUTER_MODEL_SYNTHESIS || "gpt-6.3-astra";
    const synthesisPrompt = [
      "Kamu adalah koordinator utama RuStudio AI.",
      "Gabungkan hasil spesialis menjadi satu jawaban yang jelas, akurat, dan tidak berulang.",
      "Utamakan kode Luau yang konsisten dengan hasil review. Jika spesialis berbeda pendapat, jelaskan pilihan yang paling masuk akal.",
      "Sertakan lokasi pemasangan Script/LocalScript/ModuleScript bila relevan.",
      "Jawab dalam bahasa Indonesia. Jangan mengklaim kode sudah diuji atau dijalankan.",
      "Jangan meminta API key, password, cookie, atau data rahasia.",
      "Hasil spesialis:",
      ...successful.map(x => `--- ${x.role} (${x.model}) ---\n${x.answer}`),
      failed.length ? `Model yang gagal: ${failed.map(x => x.role).join(", ")}.` : ""
    ].filter(Boolean).join("\n\n");

    let finalReply;
    let synthesisUsed = true;
    try {
      finalReply = await callModel(synthesisModel, [
        { role: "user", content: `Permintaan asli:\n${latestUser}\n\n${synthesisPrompt}` }
      ], "Kamu menyusun jawaban final RuStudio AI dari hasil kerja beberapa model.");
    } catch (error) {
      // Keep the service useful if the coordinator model is unavailable.
      synthesisUsed = false;
      finalReply = "Model koordinator belum berhasil. Berikut gabungan hasil model yang tersedia:\n\n" +
        successful.map(x => `### ${x.role}\n${x.answer}`).join("\n\n");
    }

    res.json({
      reply: finalReply,
      workflow: {
        successfulModels: successful.map(x => ({ role: x.role, model: x.model })),
        failedModels: failed,
        synthesisModel,
        synthesisUsed
      }
    });
  } catch (error) {
    console.error("Multi-model error:", error);
    res.status(502).json({ error: "Gagal menjalankan workflow multi-model AgentRouter." });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    configured: Boolean(process.env.AGENTROUTER_API_KEY),
    models: {
      analysis: process.env.AGENTROUTER_MODEL_ANALYSIS || "gemini-4-karbon",
      coding: process.env.AGENTROUTER_MODEL_CODING || "gemini-4-neon",
      review: process.env.AGENTROUTER_MODEL_REVIEW || "gemini-4-neon1",
      synthesis: process.env.AGENTROUTER_MODEL_SYNTHESIS || "gpt-6.3-astra"
    }
  });
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`RuStudio AI berjalan di http://localhost:${PORT}`));
