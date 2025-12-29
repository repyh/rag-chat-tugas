import path from "node:path";
import dotenv from "dotenv";
import { connect } from "@lancedb/lancedb";
import { embedText } from "./gemini.js";

dotenv.config();

const {
	LANCEDB_URI,
	LANCEDB_TABLE = "assignments",
} = process.env;

const DEFAULT_URI = path.resolve(process.cwd(), ".lancedb");

let dbPromise;
let tablePromise;

function resolveUri() {
	if (!LANCEDB_URI) return DEFAULT_URI;
	return path.isAbsolute(LANCEDB_URI)
		? LANCEDB_URI
		: path.resolve(process.cwd(), LANCEDB_URI);
}

async function getDb() {
	if (!dbPromise) {
		dbPromise = connect(resolveUri());
	}
	return dbPromise;
}

async function openExistingTable() {
	const db = await getDb();
	try {
		const table = await db.openTable(LANCEDB_TABLE);
		return table;
	} catch (err) {
		const message = err?.message || "";
		if (message.includes("not found") || message.includes("does not exist")) {
			return null;
		}
		throw err;
	}
}

async function ensureTable(vectorSample) {
	const existing = await openExistingTable();
	if (existing) {
		tablePromise = Promise.resolve(existing);
		return existing;
	}
	if (!vectorSample) {
		throw new Error("[lancedb] Table does not exist yet. Run ingest to create it.");
	}
	const db = await getDb();
	const seedRow = [{
		vector: vectorSample,
		text: "__seed__",
		path: "__seed__",
		paths: ["__seed__"],
		chunk_id: -1,
	}];
	await db.createTable(LANCEDB_TABLE, seedRow);
	const table = await db.openTable(LANCEDB_TABLE);
	await table.delete("chunk_id = -1");
	tablePromise = Promise.resolve(table);
	return table;
}

async function getTable(options = {}) {
	if (tablePromise) return tablePromise;
	const { createIfMissing = false, vectorSample } = options;
	const existing = await openExistingTable();
	if (existing) {
		tablePromise = Promise.resolve(existing);
		return existing;
	}
	if (createIfMissing) {
		return ensureTable(vectorSample);
	}
	throw new Error("[lancedb] Table not found. Run ingest first.");
}

export async function ensureCollectionDynamic() {
	const sampleVector = await embedText("hello world");
	await getTable({ createIfMissing: true, vectorSample: sampleVector });
	return sampleVector.length;
}

function escapeLiteral(value) {
	return String(value).replace(/'/g, "''");
}

export async function upsertChunks(chunks) {
	if (!Array.isArray(chunks) || chunks.length === 0) return { count: 0 };

	const rows = [];
	for (const chunk of chunks) {
		const vector = await embedText(chunk.text);
		rows.push({
			vector,
			text: chunk.text,
			path: chunk.path,
			paths: Array.isArray(chunk.paths) && chunk.paths.length > 0
				? chunk.paths
				: chunk.path
					? [chunk.path]
					: [],
			chunk_id: chunk.chunk_id,
		});
	}

	const table = await getTable({ createIfMissing: true, vectorSample: rows[0].vector });

	for (const row of rows) {
		const filter = `path = '${escapeLiteral(row.path)}' AND chunk_id = ${row.chunk_id}`;
		await table.delete(filter);
	}

	try {
		await table.add(rows);
	} catch (err) {
		const message = err?.message || "";
		if (message.includes("Found field not in schema: paths")) {
			// Fallback for older tables without 'paths' column
			const rowsNoPaths = rows.map(({ paths, ...r }) => r);
			await table.add(rowsNoPaths);
		} else {
			throw err;
		}
	}
	return { count: rows.length };
}

export async function searchSimilar(text, limit = 5) {
	let table;
	try {
		table = await getTable();
	} catch (err) {
		const message = err?.message || "";
		if (message.includes("not found")) {
			return [];
		}
		throw err;
	}

	const vector = await embedText(text);
	let rows;
	try {
		rows = await table
			.search(vector)
			.limit(limit)
			.select(["text", "path", "paths", "chunk_id", "_distance"])
			.toArray();
	} catch (err) {
		const message = err?.message || "";
		if (/paths/.test(message)) {
			rows = await table
				.search(vector)
				.limit(limit)
				.select(["text", "path", "chunk_id", "_distance"])
				.toArray();
		} else {
			throw err;
		}
	}

	return rows.map((row) => {
		const rawPaths = row.paths;
		const paths = Array.isArray(rawPaths)
			? rawPaths
			: rawPaths && typeof rawPaths.toArray === "function"
				? rawPaths.toArray()
				: rawPaths
					? [rawPaths].flat().map((p) => String(p))
					: [];
		return {
			payload: {
				text: row.text,
				path: row.path,
				paths,
				chunk_id: row.chunk_id,
			},
			// Convert distance to a bounded score for display (higher is better)
			score: typeof row._distance === "number" ? 1 / (1 + row._distance) : undefined,
		};
	});
}

export async function listVectors(limit = 200) {
	let table;
	try {
		table = await getTable();
	} catch (err) {
		const message = err?.message || "";
		if (message.includes("not found")) return [];
		throw err;
	}

	const safeLimit = Math.max(1, Math.min(Number(limit) || 1, 1000));
	let rows;
	try {
		rows = await table
			.query()
			.select(["text", "path", "paths", "chunk_id", "vector"])
			.limit(safeLimit)
			.toArray();
	} catch (err) {
		const message = err?.message || "";
		if (/paths/.test(message)) {
			rows = await table
				.query()
				.select(["text", "path", "chunk_id", "vector"])
				.limit(safeLimit)
				.toArray();
		} else {
			throw err;
		}
	}

	return rows.map((row) => {
		const vectorRaw = row.vector;
		let vector = [];
		if (Array.isArray(vectorRaw)) vector = vectorRaw;
		else if (typeof vectorRaw?.toArray === "function") vector = vectorRaw.toArray();
		else if (Array.isArray(vectorRaw?.values)) vector = vectorRaw.values;
		else if (Array.isArray(vectorRaw?.data)) vector = vectorRaw.data;
		else if (ArrayBuffer.isView(vectorRaw)) vector = Array.from(vectorRaw);
		else vector = [];
		if (!Array.isArray(vector)) {
			vector = ArrayBuffer.isView(vector) ? Array.from(vector) : Array.from(vector ?? []);
		}
		const rawPaths = row.paths;
		const paths = Array.isArray(rawPaths)
			? rawPaths
			: rawPaths && typeof rawPaths.toArray === "function"
				? rawPaths.toArray()
				: rawPaths
					? [rawPaths].flat().map((p) => String(p))
					: row.path
						? [row.path]
						: [];
		return {
			path: row.path,
			paths,
			chunk_id: row.chunk_id,
			text: row.text,
			vectorLength: vector.length,
			vector2d: [vector[0] ?? 0, vector[1] ?? 0],
			vectorPreview: vector.slice(0, 6),
		};
	});
}
