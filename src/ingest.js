import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { glob } from "glob";
import removeMd from "remove-markdown";
import { chunkText } from "./utils/chunk.js";
// import { extractTextFromImages } from "./utils/ocr.js";
import { ensureCollectionDynamic, upsertChunks } from "./clients/lancedb.js";

dotenv.config();

const RESOURCES_DIR = path.resolve(process.cwd(), "resources");
const TEXT_FILE_EXTENSIONS = new Set([".md", ".txt"]);
// const IMAGE_FILE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
// const MAX_IMAGES_PER_BATCH = Math.max(1, Number(process.env.OCR_BATCH_SIZE || 5) || 5);

function readTextFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf-8");
  if (filePath.endsWith(".md")) {
    return removeMd(raw);
  }
  return raw;
}

async function readResourceFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (TEXT_FILE_EXTENSIONS.has(ext)) {
    return readTextFile(filePath);
  }
  return "";
}



async function ingest() {
  console.log(`[ingest] Reading resources from ${RESOURCES_DIR}`);
  if (!fs.existsSync(RESOURCES_DIR)) {
    console.error("[ingest] resources/ folder not found.");
    process.exit(1);
  }

  const files = await glob("**/*.{md,txt}", {
    cwd: RESOURCES_DIR,
    absolute: true,
    nocase: true,
  });
  if (files.length === 0) {
    console.warn("[ingest] No supported files found in resources/. Add your notes and retry.");
    return;
  }

  const vectorSize = await ensureCollectionDynamic();
  console.log(`[ingest] Ensured collection with vector size ${vectorSize}`);

  const textFiles = files.filter((file) => {
    const ext = path.extname(file).toLowerCase();
    return TEXT_FILE_EXTENSIONS.has(ext);
  });


  let totalChunks = 0;
  for (const file of textFiles) {
    const rel = path.relative(RESOURCES_DIR, file);
    const relPaths = [rel];
    const text = readTextFile(file)?.trim();
    if (!text) {
      console.warn(`[ingest] Skipping ${rel} (no text extracted)`);
      continue;
    }
    const chunks = chunkText(text, 3000);
    if (chunks.length === 0) {
      console.warn(`[ingest] Skipping ${rel} (no chunks generated)`);
      continue;
    }
    const chunkPayloads = chunks.map((c, i) => ({ text: c, path: rel, paths: relPaths, chunk_id: i }));
    const { count } = await upsertChunks(chunkPayloads);
    totalChunks += count;
    console.log(`[ingest] Upserted ${count} chunks from ${rel}`);
  }

  console.log(`[ingest] Done. Total chunks upserted: ${totalChunks}`);
}

const modulePath = fileURLToPath(import.meta.url);
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : null;

if (invokedPath && path.resolve(modulePath) === invokedPath) {
  ingest().catch((err) => {
    console.error("[ingest] Error:", err);
    process.exit(1);
  });
}
