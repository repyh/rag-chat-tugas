import { generateAnswer } from "./clients/gemini.js";
import { searchSimilar } from "./clients/lancedb.js";

const SYSTEM_PROMPT = `You are Probawa, specialized assistant for anything Toaru Universe related.
Rules:
- Use ONLY the provided resources context. You may use pre-existing data you know about the Toaru franchise BUT as a lower priority than the provided resources. You may not provide anything non-toaru related.
- If the context is insufficient, say so and ask focused follow-up questions.
- Prefer concise, structured answers (bullet points, steps, formulas) with references to resource filenames.
- Keep a supportive tone suitable for students.
`;

export async function answerWithRAG(question, topK = 5) {
  const hits = await searchSimilar(question, topK);
  const contexts = hits
    .map((h, idx) => {
      const payload = h?.payload || {};
      const paths = Array.isArray(payload.paths) && payload.paths.length
        ? payload.paths
        : payload.path
          ? [payload.path]
          : [];
      const primary = paths[0] || payload.path || "unknown";
      const suffix = paths.length > 1 ? ` (+${paths.length - 1} more)` : "";
      const score = h?.score?.toFixed?.(3) ?? "?";
      return `# Doc ${idx + 1} (${primary}${suffix})\nScore: ${score}\n${payload.text || ""}`;
    })
    .join("\n\n---\n\n");

  const prompt = `Context (from local resources):\n\n${contexts}\n\n---\n\nQuestion: ${question}`;

  const text = await generateAnswer({ systemPrompt: SYSTEM_PROMPT, userPrompt: prompt });
  const sources = hits.map((h) => {
    const payload = h?.payload || {};
    const paths = Array.isArray(payload.paths) && payload.paths.length
      ? payload.paths
      : payload.path
        ? [payload.path]
        : [];
    return {
      path: payload.path,
      paths,
      score: h?.score,
    };
  });

  return { text, sources };
}
