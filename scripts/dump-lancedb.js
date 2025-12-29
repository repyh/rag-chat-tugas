import { connect } from "@lancedb/lancedb";
import path from "node:path";

async function main() {
  const uri = path.resolve(process.cwd(), ".lancedb");
  const db = await connect(uri);
  const table = await db.openTable("assignments");
  const data = await table.query().limit(10).toArray();
  console.dir(data, { depth: null });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
