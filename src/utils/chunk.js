// Simple sentence-aware chunking to ~3000 characters per chunk
export function chunkText(text, maxChars = 3000) {
  if (!text) return [];
  const sentences = text
    .replace(/\r\n?/g, "\n")
    .split(/(?<=[.!?])\s+/);

  const chunks = [];
  let current = "";

  for (const s of sentences) {
    if ((current + " " + s).trim().length > maxChars) {
      if (current) chunks.push(current.trim());
      if (s.length > maxChars) {
        // Extremely long sentence: hard-split
        for (let i = 0; i < s.length; i += maxChars) {
          chunks.push(s.slice(i, i + maxChars));
        }
        current = "";
      } else {
        current = s;
      }
    } else {
      current = (current + " " + s).trim();
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}
