import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from "dotenv";

dotenv.config();

const { GOOGLE_API_KEY } = process.env;
if (!GOOGLE_API_KEY) {
  console.warn("[warn] GOOGLE_API_KEY is not set. Set it in your .env to enable embeddings and chat.");
}

export const EMBEDDING_MODEL = "text-embedding-004"; // vector size determined at runtime
export const GENERATION_MODEL = "gemini-2.5-flash";

const genAI = new GoogleGenerativeAI(GOOGLE_API_KEY || "");

export function getEmbeddingModel() {
  return genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
}

export function getGenerationModel() {
  return genAI.getGenerativeModel({ model: GENERATION_MODEL });
}

export async function embedText(text) {
  const model = getEmbeddingModel();
  const result = await model.embedContent(text);
  const embedding = result?.embedding?.values;
  if (!embedding) throw new Error("Failed to obtain embedding values");
  return embedding;
}

export async function generateAnswer({ systemPrompt, userPrompt }) {
  const model = getGenerationModel();
  const prompt = `${systemPrompt}\n\nUser Question:\n${userPrompt}`;
  const result = await model.generateContent(prompt);
  return result.response.text();
}
