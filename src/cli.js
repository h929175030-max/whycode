#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getGitDiff, getGitLog, getCommitHash } from "./git.js";
import { analyzeCodeChange, hasApiKey, truncateDiff, parseDiffStats, parseChangedFiles } from "./ai.js";
import { ensureDirs, writeLatest, writeHistory } from "./storage.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf-8"));
const VERSION = pkg.version;

const SEPARATOR = "\u2500".repeat(30);
const SPINNER_FRAMES = ["\u2821", "\u2811", "\u2809", "\u2819", "\u281A", "\u280A"];

let spinInterval;

function spin(label) {
  let i = 0;
  spinInterval = setInterval(() => {
    const frame = SPINNER_FRAMES[i % SPINNER_FRAMES.length];
    process.stdout.write(`\r${frame} ${label}...`);
    i++;
  }, 120);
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

function parseArgs(argv) {
  const args = argv.slice(2);
  const scope = {};
  const knownFlags = new Set([
    "--staged", "--working", "--commit", "-c", "--range", "-r",
    "--from", "--to", "--last", "-n", "--markdown", "-m",
    "--mock", "--help", "-h", "--version", "-v",
  ]);

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("-") && !knownFlags.has(arg)) {
      process.stderr.write(`\n\u26A0\uFE0F  Unknown option: ${arg}\n`);
      process.stderr.write("   Run whycode --help for available options.\n\n");
      process.exit(1);
    }

    if (arg === "--staged") scope.staged = true;
    else if (arg === "--working") scope.working = true;
    else if (arg === "--commit" || arg === "-c") {
      const val = args[++i];
      if (!val || val.startsWith("-")) {
        process.stderr.write("\n\u274C  --commit requires a commit hash.\n\n");
        process.exit(1);
      }
      scope.commit = val;
    } else if (arg === "--range" || arg === "-r") {
      const val = args[++i];
      if (!val || val.startsWith("-")) {
        process.stderr.write("\n\u274C  --range requires a value like abc123..def456 or main..feature.\n\n");
        process.exit(1);
      }
      const parts = val.split("..");
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        process.stderr.write("\n\u274C  --range format: abc123..def456 or main..feature\n\n");
        process.exit(1);
      }
      scope.range = { from: parts[0], to: parts[1] };
    } else if (arg === "--from") {
      const val = args[++i];
      if (!val || val.startsWith("-")) {
        process.stderr.write("\n\u274C  --from requires a branch or commit ref.\n\n");
        process.exit(1);
      }
      if (!scope.range) scope.range = { from: val, to: "HEAD" };
      else scope.range.from = val;
    } else if (arg === "--to") {
      const val = args[++i];
      if (!val || val.startsWith("-")) {
        process.stderr.write("\n\u274C  --to requires a branch or commit ref.\n\n");
        process.exit(1);
      }
      if (!scope.range) scope.range = { from: "HEAD~1", to: val };
      else scope.range.to = val;
    } else if (arg === "--last" || arg === "-n") {
      const val = args[++i];
      const num = parseInt(val, 10);
      if (!val || val.startsWith("-") || isNaN(num) || num < 1) {
        process.stderr.write("\n\u274C  --last requires a positive number.\n\n");
        process.exit(1);
      }
      scope.last = num;
    } else if (arg === "--markdown" || arg === "-m") {
      scope.markdown = true;
    } else if (arg === "--mock") {
      scope.mock = true;
    } else if (arg === "--help" || arg === "-h") {
      scope.help = true;
    } else if (arg === "--version" || arg === "-v") {
      scope.version = true;
    }
  }

  const scopeModes = [
    scope.staged && "staged",
    scope.working && "working",
    scope.commit && "commit",
    scope.range && "range",
    scope.last && "last",
  ].filter(Boolean);

  if (scopeModes.length > 1) {
    process.stderr.write(`\n\u274C  Conflicting options: --${scopeModes.join(", --")}\n`);
    process.stderr.write("   Use only one scope at a time.\n\n");
    process.exit(1);
  }

  return scope;
}

function showHelp() {
  process.stdout.write(`
\u{1F9E0} WhyCode v${VERSION}
Understand every commit. Not just what changed — but why.

Usage:
  npx whycode                Analyze last commit (HEAD~1 \u2192 HEAD)
  npx whycode --staged       Analyze staged changes
  npx whycode --working      Analyze unstaged working directory changes
  npx whycode --commit abc   Analyze a specific commit
  npx whycode --last 5       Analyze last 5 commits
  npx whycode --range abc..def   Analyze diff between two commits
  npx whycode --from main --to feature  Analyze diff between branches
  npx whycode --markdown     Output full Markdown report

Options:
  --staged                   Analyze staged (cached) changes
  --working                  Analyze unstaged working directory changes
  --commit, -c <hash>       Analyze a specific commit
  --last, -n <number>       Analyze last N commits
  --range, -r <a..b>        Analyze diff between two refs (commit/branch/tag)
  --from <ref>               Start ref for range (use with --to)
  --to <ref>                 End ref for range (use with --from)
  --mock                     Use rule-based analysis without AI (no API key needed)
  --markdown, -m             Output full Markdown report to stdout
  --help, -h                 Show this help
  --version, -v              Show version

Environment:
  DEEPSEEK_API_KEY           Use DeepSeek for AI analysis (recommended)
  OPENAI_API_KEY             Use OpenAI for AI analysis

Without an API key, use --mock for basic rule-based analysis.

`);
  process.exit(0);
}

const scope = parseArgs(process.argv);

if (scope.help) showHelp();
if (scope.version) {
  process.stdout.write(`whycode v${VERSION}\n`);
  process.exit(0);
}

try {
  const diff = getGitDiff(scope);

  if (!diff || diff.trim().length === 0) {
    process.stderr.write("\n\u26A0\uFE0F  No changes detected.\n");
    if (scope.staged) {
      process.stderr.write("   Stage some changes first: git add <file>\n\n");
    } else if (scope.working) {
      process.stderr.write("   Make some changes first, or use --staged for staged changes.\n\n");
    } else {
      process.stderr.write("   Make sure you have at least two commits in this repository.\n\n");
    }
    process.exit(1);
  }

  const { diff: safeDiff, truncated, totalFiles, keptFiles, originalSize, summaryOnly } = truncateDiff(diff);

  if (!hasApiKey() && !scope.mock) {
    stopSpin();
    process.stderr.write("\n\u274C  No AI API key configured.\n");
    process.stderr.write("   Set one of:\n");
    process.stderr.write("     DEEPSEEK_API_KEY=...\n");
    process.stderr.write("     OPENAI_API_KEY=...\n");
    process.stderr.write("\n   Or use --mock for basic rule-based analysis.\n\n");
    process.exit(1);
  }

  if (scope.mock && !hasApiKey()) {
    process.stderr.write("\n\u26A0\uFE0F  Running in mock mode (no AI analysis).\n");
    process.stderr.write("   Results are rule-based, not AI-powered.\n\n");
  }

  const log = getGitLog(scope);
  const hash = getCommitHash(scope);

  spin("Analyzing git changes");

  const result = await analyzeCodeChange(safeDiff, log, scope.mock);

  stopSpin();

  if (scope.markdown) {
    const md = buildMarkdown(result, scope, hash, truncated, totalFiles, keptFiles);
    process.stdout.write(md);
    ensureDirs();
    writeLatest(md);
    writeHistory(md);
    process.exit(0);
  }

  process.stdout.write(`\n\u{1F9E0} WhyCode v${VERSION}\n${SEPARATOR}\n\n`);

  const changedFiles = parseChangedFiles(diff);
  const diffStats = parseDiffStats(diff);

  if (scope.staged) {
    process.stdout.write(`\u{1F4CB}  Scope: staged changes\n`);
  } else if (scope.working) {
    process.stdout.write(`\u{1F4CB}  Scope: working directory\n`);
  } else if (scope.range) {
    process.stdout.write(`\u{1F4CB}  Range: ${scope.range.from}..${scope.range.to}\n`);
  } else {
    const shortHash = hash.slice(0, 7);
    process.stdout.write(`\u{1F4CB}  Commit: ${shortHash}\n`);
  }

  process.stdout.write(`\u{1F4C4}  Files: ${changedFiles.length} changed ${diffStats}\n\n`);

  section("\u2699\uFE0F", "WHAT", result.what);
  section("\uD83D\uDCA1", "WHY", result.why);
  section("\u26A0\uFE0F", "RISK", result.risk);
  section("\uD83D\uDCE6", "IMPACT", result.impact);
  section("\uD83D\uDCCA", "CONFIDENCE", result.confidence);

  if (result.mock) {
    process.stdout.write(`\u{1F916}  [MOCK] Rule-based analysis only. Use an API key for AI-powered insights.\n\n`);
  }

  if (truncated) {
    const sizeKB = Math.round((originalSize || 0) / 1024);
    if (summaryOnly) {
      process.stdout.write(`\u{1F4CA}  Diff too large (${sizeKB}KB): showing file-level summary of ${totalFiles} file(s)\n\n`);
    } else {
      process.stdout.write(`\u2702\uFE0F  Diff truncated: showing ${keptFiles} of ${totalFiles} file(s) (original: ${sizeKB}KB)\n\n`);
    }
  }

  if (result.model) {
    const inputTokens = result.promptTokens || 0;
    const outputTokens = result.completionTokens || 0;
    let cost;
    if (result.model === "deepseek-chat") {
      cost = (inputTokens * 0.00000014) + (outputTokens * 0.00000028);
    } else {
      cost = (inputTokens * 0.00000015) + (outputTokens * 0.0000006);
    }
    const costStr = cost < 0.001 ? cost.toFixed(6) : cost.toFixed(4);
    process.stdout.write(`\u{1F4B0}  Model: ${result.model} | Tokens: ${inputTokens}+${outputTokens} | Cost: ~$${costStr}\n\n`);
  }

  const markdown = buildMarkdown(result, scope, hash, truncated, totalFiles, keptFiles);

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

function buildMarkdown(result, scope, hash, truncated, totalFiles, keptFiles) {
  let scopeLine;
  if (scope.staged) {
    scopeLine = "**Scope:** staged changes\n";
  } else if (scope.working) {
    scopeLine = "**Scope:** working directory\n";
  } else if (scope.range) {
    scopeLine = `**Range:** ${scope.range.from}..${scope.range.to}\n`;
  } else {
    const shortHash = hash ? hash.slice(0, 7) : "unknown";
    scopeLine = `**Commit:** ${shortHash}\n`;
  }

  const parts = [
    "## WhyCode Report\n",
    scopeLine,
    `### WHAT\n${result.what}\n`,
    `### WHY\n${result.why}\n`,
    `### RISK\n${result.risk}\n`,
    `### IMPACT\n${result.impact}\n`,
    `### CONFIDENCE\n${result.confidence}\n`,
  ];

  if (result.mock) {
    parts.push("\n> **Note:** This is a mock/rule-based analysis. Use an API key for AI-powered insights.\n");
  }

  if (result.model) {
    parts.push(`### META\nModel: ${result.model} | Tokens: ${result.tokens}\n`);
  }

  if (truncated) {
    parts.push(`\n> Diff truncated: showing ${keptFiles} of ${totalFiles} file(s).\n`);
  }

  return parts.join("\n");
}