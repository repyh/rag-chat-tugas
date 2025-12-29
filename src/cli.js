#!/usr/bin/env node
import dotenv from "dotenv";
import process from "node:process";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import chalk from "chalk";
import ora from "ora";
import { answerWithRAG } from "./chat.js";
import { ensureCollectionDynamic } from "./clients/lancedb.js";

dotenv.config();

const MIN_WIDTH = 50;
const MAX_WIDTH = 100;

function cliWidth() {
  const cols = output?.columns ?? process.stdout?.columns ?? 80;
  return Math.max(Math.min(cols, MAX_WIDTH), MIN_WIDTH);
}

function divider() {
  return chalk.dim("─".repeat(cliWidth()));
}

function stylizeAnswer(raw) {
  if (!raw) return chalk.dim("(no answer)");
  return raw
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      if (/^#{1,6}\s/.test(trimmed)) {
        const level = trimmed.match(/^#+/)[0].length;
        const title = trimmed.replace(/^#{1,6}\s*/, "");
        const color = level <= 2 ? chalk.bold.yellow : chalk.bold.magenta;
        return color(title);
      }
      if (/^[-*]\s+/.test(trimmed)) return chalk.green(line);
      if (/^\d+\.\s+/.test(trimmed)) return chalk.cyan(line);
      if (/^>/.test(trimmed)) return chalk.dim(line);
      return line;
    })
    .join("\n");
}

function renderSources(sources) {
  console.log(`\n${chalk.bold.magenta("Sources")}`);
  if (!sources || sources.length === 0) {
    console.log(chalk.dim("  • (no matching context)"));
    return;
  }

  sources.forEach((source, idx) => {
    const paths = Array.isArray(source?.paths) && source.paths.length
      ? source.paths
      : source?.path
        ? [source.path]
        : ["unknown"];
    const primary = paths[0];
    const extra = paths.length > 1 ? chalk.dim(` +${paths.length - 1} more`) : "";
    const score = Number.isFinite(source?.score)
      ? chalk.yellow(source.score.toFixed(3))
      : chalk.dim("—");
    const scoreLabel = `${chalk.dim("(score ")}${score}${chalk.dim(")")}`;
    console.log(`  ${chalk.dim(String(idx + 1).padStart(2, "0"))} ${chalk.cyan(primary)}${extra} ${scoreLabel}`);
  });
}

function parseArgs(argv) {
  const out = { topK: 5, once: null, showSources: true, help: false };
  for (const a of argv.slice(2)) {
    if (a === "--help" || a === "-h") out.help = true;
    else if (a.startsWith("--topK=")) out.topK = Math.max(1, Math.min(parseInt(a.split("=")[1], 10) || 5, 10));
    else if (a.startsWith("--once=")) out.once = a.slice("--once=".length).replace(/^\"|\"$/g, "");
    else if (a === "--no-sources") out.showSources = false;
  }
  return out;
}

function printHelp() {
  console.log(`Chat Tugas CLI\n\nUsage:\n  node src/cli.js [--topK=5] [--no-sources] [--once="your question"]\n\nOptions:\n  --topK=<n>        Number of context chunks to retrieve (1..10).\n  --no-sources      Hide sources list in output.\n  --once="..."      Run one single question and exit.\n  -h, --help        Show this help.\n\nInteractive commands:\n  :q                Quit\n`);
}

function renderBanner() {
  const title = chalk.bgBlueBright.black.bold(" CHAT TUGAS ");
  const subtitle = chalk.bold.white("Local RAG study buddy");
  console.log(`\n${title} ${chalk.dim(subtitle)}\n${divider()}`);
}

function formatDuration(ms) {
  if (!Number.isFinite(ms)) return "?";
  const seconds = ms / 1000;
  if (seconds < 1) return `${(seconds * 1000).toFixed(0)}ms`;
  return `${seconds.toFixed(seconds >= 10 ? 0 : 2)}s`;
}

function createSpinner(options = {}) {
  return ora({ discardStdin: false, spinner: "dots", ...options }).start();
}

async function askOnce(question, { topK, showSources, rethrow } = {}) {
  const trimmed = question?.trim();
  if (!trimmed) return null;

  console.log(`\n${chalk.bold.cyan("You")} ${chalk.dim("▸")} ${trimmed}`);

  const spinner = createSpinner({ text: chalk.dim("Gathering context and drafting a response…") });

  const started = Date.now();
  try {
    const result = await answerWithRAG(trimmed, topK ?? 5);
    spinner.succeed(chalk.green(`Answer ready in ${formatDuration(Date.now() - started)}`));

    console.log(divider());
    console.log(`${chalk.bold.green("Assistant")} ${chalk.dim("▸")}\n`);
    console.log(stylizeAnswer(result.text));

    if (showSources !== false) {
      renderSources(result.sources);
    }

    console.log(`\n${divider()}`);
    return result;
  } catch (err) {
    spinner.fail(chalk.red("Unable to complete the request"));
    console.error(chalk.red(`[cli] ${err?.message || err}`));
    console.log(`\n${divider()}`);
    if (rethrow) throw err;
    return null;
  }
}

async function main() {
  const { GOOGLE_API_KEY } = process.env;
  const args = parseArgs(process.argv);

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (!GOOGLE_API_KEY) {
    console.error(chalk.red("[cli] GOOGLE_API_KEY is not set. Set it in your .env first."));
    process.exit(1);
  }

  renderBanner();

  const prep = createSpinner({ text: chalk.dim("Preparing LanceDB collection…") });
  try {
    await ensureCollectionDynamic();
    prep.succeed(chalk.green("Vector store ready"));
  } catch (e) {
    prep.warn(chalk.yellow("Continuing without pre-loading the collection"));
    console.warn(chalk.yellow(`[cli] ${e?.message || e}`));
  }

  if (args.once) {
    try {
      await askOnce(args.once, { topK: args.topK, showSources: args.showSources, rethrow: true });
      process.exit(0);
    } catch (err) {
      process.exit(1);
    }
  }

  console.log(chalk.dim("Type your question and press Enter. Use :q to quit."));
  console.log(divider());

  const rl = readline.createInterface({ input, output });
  while (true) {
    const q = await rl.question(`${chalk.bold.cyan("You")} ${chalk.dim("› ")}`);
    if (q === undefined || q === null) break;
    const trimmed = q.trim();
    if (trimmed.toLowerCase() === ":q") break;
    if (trimmed.length === 0) {
      console.log(chalk.dim("Please enter a question or :q to exit."));
      continue;
    }

    try {
      await askOnce(trimmed, { topK: args.topK, showSources: args.showSources });
    } catch (err) {
      console.error(chalk.red(`[cli] ${err?.message || err}`));
    }
  }

  rl.close();
  console.log(`\n${chalk.dim("Goodbye!")} ${chalk.green("✨")}`);
}

main().catch((e) => {
  console.error(chalk.red(`[cli] Fatal: ${e?.message || e}`));
  process.exit(1);
});
