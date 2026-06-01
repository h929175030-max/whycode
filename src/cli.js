#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getGitDiff, getGitLog } from "./git.js";
import { analyzeCodeChange } from "./ai.js";
import { ensureDirs, writeLatest, writeHistory } from "./storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf-8"));
const VERSION = pkg.version;

const SEPARATOR = "\u2500".repeat(30);
const DOTS = [".  ", ".. ", "..."];

let spinInterval;

function spin(label) {
  let i = 0;
  spinInterval = setInterval(() => {
    process.stdout.write(`\r${label}${DOTS[i % 3]}`);
    i++;
  }, 300);
}

function stopSpin() {
  if (spinInterval) {
    clearInterval(spinInterval);
    spinInterval = null;
  }
  process.stdout.write("\r" + " ".repeat(50) + "\r");
}

function section(icon, label, text) {
  const indent = "   ";
  const lines = text.split("\n");
  process.stdout.write(`${icon}  ${label}\n`);
  for (const line of lines) {
    process.stdout.write(`${indent}${line}\n`);
  }
  process.stdout.write("\n");
}

function relativePath(absolutePath) {
  const cwd = process.cwd();
  if (absolutePath.startsWith(cwd)) {
    return absolutePath.slice(cwd.length + 1).replace(/\\/g, "/");
  }
  return absolutePath;
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write(`
WhyCode v${VERSION}
Understand every commit. Not just what changed — but why.

Usage:
  npx whycode          Analyze HEAD~1 → HEAD
  whycode --help       Show this help

Environment:
  DEEPSEEK_API_KEY     Use DeepSeek for AI analysis (recommended)
  OPENAI_API_KEY       Use OpenAI for AI analysis

Without an API key, WhyCode runs in zero-config rule-based mode.

`);
  process.exit(0);
}

try {
  const diff = getGitDiff();

  if (!diff || diff.trim().length === 0) {
    process.stderr.write("\n\u26A0\uFE0F  No changes detected between HEAD~1 and HEAD.\n");
    process.stderr.write("   Make sure you have at least two commits in this repository.\n\n");
    process.exit(1);
  }

  const log = getGitLog();

  spin("Analyzing git changes");
  const result = await analyzeCodeChange(diff, log);
  stopSpin();

  process.stdout.write(`\n\u{1F9E0} WhyCode v${VERSION}\n${SEPARATOR}\n\n`);
  section("\u2699\uFE0F", "WHAT",     result.what);
  section("\uD83D\uDCA1", "WHY",     result.why);
  section("\u26A0\uFE0F", "RISK",    result.risk);
  section("\uD83D\uDCE6", "IMPACT",  result.impact);
  section("\uD83D\uDCCA", "CONFIDENCE", result.confidence);

  if (result.confidence !== "High") {
    process.stdout.write(`\u2139\uFE0F  Running in zero-config mode.\n`);
    process.stdout.write("   Set DEEPSEEK_API_KEY or OPENAI_API_KEY for AI analysis.\n\n");
  }

  const markdown = buildMarkdown(result);

  ensureDirs();
  const latestPath = writeLatest(markdown);
  const historyPath = writeHistory(markdown);

  process.stdout.write(`${SEPARATOR}\n`);
  process.stdout.write(`\u2713  saved to ${relativePath(latestPath)}\n`);
  process.stdout.write(`\u2713  archived to ${relativePath(dirname(historyPath))}/\n\n`);
} catch (err) {
  stopSpin();
  process.stderr.write(`\n\u274C  ${err.message}\n\n`);
  process.exit(1);
}

function buildMarkdown(result) {
  return [
    "## WhyCode Report\n",
    `### WHAT\n${result.what}\n`,
    `### WHY\n${result.why}\n`,
    `### RISK\n${result.risk}\n`,
    `### IMPACT\n${result.impact}\n`,
    `### CONFIDENCE\n${result.confidence}\n`,
  ].join("\n");
}
