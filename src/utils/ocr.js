import fs from "node:fs/promises";
import path from "node:path";
import { getGenerationModel } from "../clients/gemini.js";

const DEFAULT_PROMPT = "Extract all readable text from the provided images. Return plain text only.";
const MAX_RETRIES = Number(process.env.OCR_MAX_RETRIES || 3);
const RETRY_DELAY_MS = Number(process.env.OCR_RETRY_DELAY_MS || 2000);

function guessMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    default:
      return "image/png";
  }
}

function ensureArray(input) {
  if (!input) return [];
  return Array.isArray(input) ? input : [input];
}

function shouldSplitOnError(err) {
  const message = err?.message || "";
  const status = err?.status || err?.response?.status;
  if (status === 503) return true;
  return /overloaded|service unavailable|timeout/i.test(message);
}

function shouldRetry(err, attempt) {
  if (attempt + 1 >= MAX_RETRIES) return false;
  const status = err?.status || err?.response?.status;
  if (status === 429 || status === 500 || status === 503) return true;
  const message = err?.message || "";
  return /temporary|timeout|unavailable|overload/i.test(message);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processGroup({ files, model, prompt, attempt = 0 }) {
  if (files.length === 0) return [];
  const parts = [{ text: prompt }];
  for (const filePath of files) {
    const mimeType = guessMimeType(filePath);
    const fileBuffer = await fs.readFile(filePath);
    parts.push({
      inlineData: {
        data: fileBuffer.toString("base64"),
        mimeType,
      },
    });
  }

  try {
    const result = await model.generateContent(parts);
    const text = result?.response?.text?.()?.trim?.() || "";
    return [{ paths: files, text }];
  } catch (err) {
    const names = files.map((filePath) => path.basename(filePath)).join(", ");

    if (files.length > 1 && shouldSplitOnError(err)) {
      const mid = Math.ceil(files.length / 2);
      const left = await processGroup({ files: files.slice(0, mid), model, prompt, attempt: 0 });
      const right = await processGroup({ files: files.slice(mid), model, prompt, attempt: 0 });
      return [...left, ...right];
    }

    if (shouldRetry(err, attempt)) {
      const delay = RETRY_DELAY_MS * Math.max(1, attempt + 1);
      console.warn(`[ocr] Retry ${attempt + 1} for images (${names}) in ${delay}ms:`, err?.message || err);
      await sleep(delay);
      return processGroup({ files, model, prompt, attempt: attempt + 1 });
    }

    console.warn(`[ocr] Failed to read images (${names}):`, err?.message || err);
    return [{ paths: files, text: "" }];
  }
}

/**
 * Extract textual content from one or more image files using Gemini multimodal OCR.
 * Returns an array of { paths, text } entries subdivided as needed.
 */
export async function extractTextFromImages(imagePaths) {
  const files = ensureArray(imagePaths).filter(Boolean);
  if (files.length === 0) return [];

  const model = getGenerationModel();
  const prompt = process.env.OCR_PROMPT?.trim() || DEFAULT_PROMPT;
  return processGroup({ files, model, prompt, attempt: 0 });
}
