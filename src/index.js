import express from "express";
import dotenv from "dotenv";
import { answerWithRAG } from "./chat.js";
import { ensureCollectionDynamic, listVectors } from "./clients/lancedb.js";

dotenv.config();

const PORT = Number(process.env.PORT || 3000);

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/chat", async (req, res) => {
  try {
    const { message, topK } = req.body || {};
    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "Missing 'message' string in body." });
    }
    const result = await answerWithRAG(message, Math.max(1, Math.min(Number(topK) || 5, 10)));
    res.json(result);
  } catch (err) {
    console.error("/chat error:", err);
    res.status(500).json({ error: "Internal error", details: String(err?.message || err) });
  }
});

app.get("/vectors", async (req, res) => {
  try {
    const requestedLimit = Number(req.query.limit);
    const limit = Number.isFinite(requestedLimit) ? requestedLimit : undefined;
    const items = await listVectors(limit);
    res.json({ items });
  } catch (err) {
    console.error("/vectors error:", err);
    res.status(500).json({ error: "Failed to load vectors", details: String(err?.message || err) });
  }
});

app.listen(PORT, async () => {
  try {
    await ensureCollectionDynamic();
  } catch (e) {
    console.warn("[startup] Could not ensure collection (will try during ingest/search):", e?.message || e);
  }
  console.log(`Chat Tugas server listening on http://localhost:${PORT}`);
});
