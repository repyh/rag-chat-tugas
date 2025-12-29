import { searchSimilar } from "../src/clients/lancedb.js";

const question = process.argv.slice(2).join(" ") || "apa itu bubble sort";

const run = async () => {
  const hits = await searchSimilar(question, 3);
  console.dir(hits, { depth: null });
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
