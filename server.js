
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// =====================================
// RUSTUDIO AI CONFIGURATION
// =====================================

// AgentRouter endpoint
const API_URL = "https://agentrouter.org/v1/chat/completions";

// API Key tetap disimpan di Vercel Environment Variables
const API_KEY = process.env.AGENTROUTER_API_KEY;

// Empat model dari screenshot AgentRouter
const MODELS = {
  analysis: "gemini-4-karbon",
  coding: "gemini-4-neon",
  review: "gemini-4-neon1",
  synthesis: "gpt-6.3-astra"
};

// Plugin authentication
const PLUGIN_TOKEN = process.env.PLUGIN_ACCESS_TOKEN;

// =====================================
// MIDDLEWARE
// =====================================

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "64kb" }));

// Website frontend
app.use(express.static(path.join(__dirname, "public")));

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

// =====================================
// AGENTROUTER REQUEST
// =====================================

async function askModel(model, messages, systemPrompt) {
  if (!API_KEY) {
    throw new Error("AGENTROUTER_API_KEY belum dipasang di Vercel.");
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content: systemPrompt
        },
        ...messages
      ],
      temperature: 0.4,
      max_tokens: 1800,
      stream: false
    }),
    signal: AbortSignal.timeout(60000)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data?.error?.message ||
      data?.message ||
      `AgentRouter HTTP ${response.status}`
    );
  }

  const answer = data?.choices?.[0]?.message?.content;

  if (!answer || typeof answer !== "string") {
    throw new Error("Model tidak memberikan jawaban.");
  }

  return answer;
}

// =====================================
// MULTI MODEL AI SYSTEM
// =====================================

async function runRuStudioAI(messages) {

  const latestQuestion = [...messages]
    .reverse()
    .find(m => m.role === "user")?.content;

  if (!latestQuestion) {
    throw new Error("Pertanyaan tidak ditemukan.");
  }

  // Tiga model bekerja bersamaan
  const tasks = [
    {
      name: "ANALYSIS",
      model: MODELS.analysis,
      prompt: "Analisis kebutuhan pengguna Roblox. Berikan solusi dan pendekatan Luau."
    },
    {
      name: "CODING",
      model: MODELS.coding,
      prompt: "Buat solusi Roblox Luau yang benar. Sertakan kode dan lokasi pemasangannya."
    },
    {
      name: "REVIEW",
      model: MODELS.review,
      prompt: "Review solusi Roblox Luau. Cari bug, masalah keamanan, dan cara memperbaikinya."
    }
  ];

  const results = await Promise.allSettled(
    tasks.map(async task => ({
      name: task.name,
      model: task.model,
      answer: await askModel(
        task.model,
        messages,
        `Kamu adalah spesialis ${task.name} di RuStudio AI. ${task.prompt} Jawab dalam bahasa Indonesia.`
      )
    }))
  );

  const successful = results
    .filter(result => result.status === "fulfilled")
    .map(result => result.value);

  const failed = results
    .map((result, index) => ({
      result,
      name: tasks[index].name
    }))
    .filter(item => item.result.status === "rejected")
    .map(item => item.name);

  if (successful.length === 0) {
    throw new Error(
      "Semua model gagal. Periksa API Key, ID model, dan kuota AgentRouter."
    );
  }

  // Astra menyatukan hasil ketiga model
  const combinedResults = successful.map(item =>
    `### ${item.name} (${item.model})\n${item.answer}`
  ).join("\n\n");

  let finalAnswer;
  let synthesisUsed = true;

  try {
    finalAnswer = await askModel(
      MODELS.synthesis,
      [
        {
          role: "user",
          content: `
Pertanyaan pengguna:
${latestQuestion}

HASIL DARI TIGA MODEL:

${combinedResults}

Tugas kamu:
1. Gabungkan hasil analisis.
2. Pilih kode yang paling tepat.
3. Perhatikan hasil review.
4. Hilangkan informasi berulang.
5. Berikan satu jawaban final yang jelas.
6. Sertakan kode Luau jika diperlukan.

Jawab dalam bahasa Indonesia.
Jangan mengaku sudah menjalankan atau menguji kode.
`
        }
      ],
      "Kamu adalah GPT-6.3 Astra, koordinator utama RuStudio AI."
    );
  } catch (error) {
    synthesisUsed = false;

    finalAnswer =
      "Model Astra gagal merespons. Berikut hasil model yang tersedia:\n\n" +
      combinedResults;
  }

  return {
    reply: finalAnswer,
    workflow: {
      successfulModels: successful.map(item => ({
        name: item.name,
        model: item.model
      })),
      failedModels: failed,
      synthesisModel: MODELS.synthesis,
      synthesisUsed
    }
  };
}

// =====================================
// CHAT API
// =====================================

app.post("/api/chat", limiter, async (req, res) => {

  // Autentikasi plugin Roblox
  if (req.get("x-rustudio-client") === "roblox-plugin") {
    if (!PLUGIN_TOKEN ||
        req.get("x-rustudio-plugin-token") !== PLUGIN_TOKEN) {
      return res.status(401).json({
        error: "Token plugin tidak valid."
      });
    }
  }

  try {
    const { messages } = req.body || {};

    if (!Array.isArray(messages) ||
        messages.length === 0 ||
        messages.length > 30) {
      return res.status(400).json({
        error: "Format pesan tidak valid."
      });
    }

    const safeMessages = messages
      .filter(message =>
        message &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string"
      )
      .slice(-20)
      .map(message => ({
        role: message.role,
        content: message.content.slice(0, 10000)
      }));

    const result = await runRuStudioAI(safeMessages);

    res.json(result);

  } catch (error) {
    console.error("RuStudio AI Error:", error.message);

    res.status(502).json({
      error: error.message || "Terjadi kesalahan pada AI."
    });
  }
});

// =====================================
// HEALTH CHECK
// =====================================

app.get("/api/health", (req, res) => {
  res.json({
    name: "RuStudio AI",
    status: "online",
    configured: Boolean(API_KEY),
    models: MODELS,
    multiModel: true
  });
});

// =====================================
// FRONTEND FALLBACK
// =====================================

app.get("*", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// =====================================
// START SERVER
// =====================================

if (!process.env.VERCEL) {
  app.listen(process.env.PORT || 3000, () => {
    console.log("RuStudio AI running!");
  });
}

export default app;
