#!/usr/bin/env node

import { getGitDiff, getGitLog } from "./git.js";
import { analyzeCodeChange } from "./ai.js";
import { ensureDirs, writeLatest, writeHistory } from "./storage.js";

const SEPARATOR = "\u2500".repeat(18);

function clearLine() {
  process.stdout.write("\r" + " ".repeat(50) + "\r");
}

try {
  const diff = getGitDiff();

  if (!diff || diff.trim().length === 0) {
    process.stderr.write("\n\u26A0\uFE0F  No changes detected between HEAD~1 and HEAD.\n");
    process.stderr.write("   Make sure you have at least two commits in this repository.\n\n");
    process.exit(1);
  }

  const log = getGitLog();

  process.stdout.write("Analyzing git changes...");

  const result = await analyzeCodeChange(diff, log);

  clearLine();

  process.stdout.write(`\n\u{1F9E0} WhyCode Report\n${SEPARATOR}\n`);
  process.stdout.write(`\u2699\uFE0F WHAT:\n${result.what}\n\n`);
  process.stdout.write(`\uD83D\uDCA1 WHY:\n${result.why}\n\n`);
  process.stdout.write(`\u26A0\uFE0F RISK:\n${result.risk}\n\n`);
  process.stdout.write(`\uD83D\uDCE6 IMPACT:\n${result.impact}\n\n`);
  process.stdout.write(`\uD83D\uDCCA CONFIDENCE:\n${result.confidence}\n\n`);

  const markdown = buildMarkdown(result);

  ensureDirs();
  const latestPath = writeLatest(markdown);
  const historyPath = writeHistory(markdown);

  process.stdout.write(`\u2713 saved to ${latestPath}\n`);
  process.stdout.write(`\u2713 archived to ${historyPath}\n`);
} catch (err) {
  clearLine();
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