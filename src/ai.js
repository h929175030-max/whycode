const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

const MAX_DIFF_SIZE = 100 * 1024;
const MAX_DIFF_FILES = 10;
const SUMMARY_THRESHOLD = 300 * 1024;

function getConfig() {
  const deepseekKey = process.env.DEEPSEEK_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (deepseekKey) {
    return { url: DEEPSEEK_URL, key: deepseekKey, model: "deepseek-chat" };
  }
  if (openaiKey) {
    return { url: OPENAI_URL, key: openaiKey, model: "gpt-4o-mini" };
  }
  return null;
}

export function hasApiKey() {
  return getConfig() !== null;
}

export function truncateDiff(diff) {
  const totalSize = Buffer.byteLength(diff, "utf-8");

  if (totalSize <= MAX_DIFF_SIZE) {
    return { diff, truncated: false };
  }

  const files = splitDiffByFile(diff);
  const fileStats = files.map((content, index) => ({
    index,
    content,
    size: Buffer.byteLength(content, "utf-8"),
    name: extractFileName(content),
    added: countLines(content, "+"),
    removed: countLines(content, "-"),
  }));

  fileStats.sort((a, b) => (b.added + b.removed) - (a.added + a.removed));

  if (totalSize > SUMMARY_THRESHOLD) {
    return buildSummaryDiff(fileStats, totalSize);
  }

  const kept = [];
  let currentSize = 0;
  const keptNames = [];

  for (const stat of fileStats) {
    if (kept.length >= MAX_DIFF_FILES) break;
    if (currentSize + stat.size > MAX_DIFF_SIZE) break;
    kept.push(stat.content);
    keptNames.push(stat.name);
    currentSize += stat.size;
  }

  const droppedStats = fileStats.filter((s) => !keptNames.includes(s.name));
  let result = kept.join("\n");

  if (droppedStats.length > 0) {
    result += "\n\n--- TRUNCATED FILES SUMMARY ---\n";
    for (const stat of droppedStats) {
      result += `  ${stat.name} (+${stat.added} / -${stat.removed} lines)\n`;
    }
    result += `\n(${droppedStats.length} file(s) truncated, original diff: ${Math.round(totalSize / 1024)}KB)`;
  }

  return {
    diff: result,
    truncated: true,
    totalFiles: files.length,
    keptFiles: kept.length,
    originalSize: totalSize,
  };
}

function extractFileName(fileDiff) {
  const match = fileDiff.match(/^diff --git a\/(.+?) b\//);
  return match ? match[1] : "unknown";
}

function countLines(fileDiff, prefix) {
  let count = 0;
  const doublePrefix = prefix + prefix;
  for (const line of fileDiff.split("\n")) {
    if (line.startsWith(prefix) && !line.startsWith(doublePrefix)) count++;
  }
  return count;
}

function buildSummaryDiff(fileStats, totalSize) {
  let result = "--- LARGE DIFF SUMMARY ---\n";
  result += `Total: ${fileStats.length} file(s), ${Math.round(totalSize / 1024)}KB\n\n`;

  for (const stat of fileStats) {
    result += `File: ${stat.name} (+${stat.added} / -${stat.removed} lines)\n`;
    const headerEnd = stat.content.indexOf("@@");
    if (headerEnd > 0) {
      const header = stat.content.slice(0, Math.min(headerEnd + 50, stat.size));
      result += header.split("\n").slice(0, 3).join("\n") + "\n";
    }
    result += "\n";
  }

  result += `\nNote: Full diff is too large (${Math.round(totalSize / 1024)}KB). Showing file-level summary only.`;

  return {
    diff: result,
    truncated: true,
    totalFiles: fileStats.length,
    keptFiles: 0,
    originalSize: totalSize,
    summaryOnly: true,
  };
}

function splitDiffByFile(diff) {
  const parts = [];
  const regex = /^diff --git /gm;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(diff)) !== null) {
    if (match.index > 0) {
      parts.push(diff.slice(lastIndex, match.index));
    }
    lastIndex = match.index;
  }

  if (lastIndex < diff.length) {
    parts.push(diff.slice(lastIndex));
  }

  return parts;
}

export function buildPrompt(diff, commitMessage) {
  return [
    "You are a senior software engineer and code reviewer.",
    "",
    "Analyze the git diff and explain:",
    "WHAT changed",
    "WHY it was changed",
    "RISK level (Low/Medium/High)",
    "IMPACT scope",
    "",
    `Commit message:\n${commitMessage}`,
    "",
    `Diff:\n${diff}`,
    "",
    'Return JSON only:',
    '{',
    '  "what": "",',
    '  "why": "",',
    '  "risk": "",',
    '  "impact": "",',
    '  "confidence": 0',
    '}',
  ].join("\n");
}

const API_TIMEOUT = 30_000;

export async function callLLM(prompt) {
  const config = getConfig();
  if (!config) {
    throw new Error("No API key found. Set DEEPSEEK_API_KEY or OPENAI_API_KEY.");
  }

  const response = await fetch(config.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.key}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1,
    }),
    signal: AbortSignal.timeout(API_TIMEOUT),
  });

  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const content = data.choices[0].message.content;
  const usage = data.usage || {};

  return {
    content,
    model: config.model,
    tokens: usage.total_tokens || 0,
    promptTokens: usage.prompt_tokens || 0,
    completionTokens: usage.completion_tokens || 0,
  };
}

function parseJsonResponse(text) {
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "").trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function formatConfidence(value) {
  if (typeof value === "number") {
    return `${Math.round(value)}%`;
  }
  if (value === "High") return "85%";
  if (value === "Medium") return "55%";
  if (value === "Low") return "25%";
  return String(value);
}

function mockAnalyze(diff, commitMessage) {
  const files = parseChangedFiles(diff);
  const stats = parseDiffStats(diff);
  return {
    what: `This commit modifies ${files.length} file(s): ${files.join(", ")}. ${stats}`,
    why: commitMessage
      ? `Based on the commit message: "${commitMessage.trim()}"`
      : "No commit message provided.",
    risk: files.length > 5 ? "High" : files.length > 2 ? "Medium" : "Low",
    impact: `Affects ${files.length} file(s). ${getImpactDetail(files)}`,
    confidence: "25%",
    model: null,
    tokens: 0,
  };
}

export function parseDiffStats(diff) {
  let added = 0;
  let removed = 0;
  const lines = diff.split("\n");
  for (const line of lines) {
    if (line.startsWith("+") && !line.startsWith("+++")) added++;
    else if (line.startsWith("-") && !line.startsWith("---")) removed++;
  }
  if (added === 0 && removed === 0) return "";
  return `(+${added} / -${removed} lines)`;
}

export async function analyzeCodeChange(diff, commitMessage, allowMock = false) {
  const config = getConfig();

  if (!config) {
    if (allowMock) {
      const result = mockAnalyze(diff, commitMessage);
      result.mock = true;
      return result;
    }
    throw new Error("No API key found. Set DEEPSEEK_API_KEY or OPENAI_API_KEY, or use --mock for basic analysis.");
  }

  try {
    const prompt = buildPrompt(diff, commitMessage);
    const llmResult = await callLLM(prompt);
    const parsed = parseJsonResponse(llmResult.content);

    if (parsed && parsed.what && parsed.why && parsed.risk && parsed.impact) {
      parsed.confidence = formatConfidence(parsed.confidence || "High");
      parsed.model = llmResult.model;
      parsed.tokens = llmResult.tokens;
      parsed.promptTokens = llmResult.promptTokens;
      parsed.completionTokens = llmResult.completionTokens;
      return parsed;
    }

    const fallback = mockAnalyze(diff, commitMessage);
    fallback.confidence = "15% (parse failed)";
    fallback.model = llmResult.model;
    fallback.tokens = llmResult.tokens;
    fallback.promptTokens = llmResult.promptTokens;
    fallback.completionTokens = llmResult.completionTokens;
    return fallback;
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      throw new Error("API request timed out (30s). Try a smaller diff or check your network.");
    }
    throw err;
  }
}

export function parseChangedFiles(diff) {
  const files = [];
  const regex = /^diff --git a\/(.+?) b\//gm;
  let match;
  while ((match = regex.exec(diff)) !== null) {
    files.push(match[1]);
  }
  return files;
}

function getImpactDetail(files) {
  const hasConfig = files.some((f) => f.includes("config") || f.includes(".json") || f.includes(".yml"));
  const hasSource = files.some((f) => f.endsWith(".js") || f.endsWith(".ts") || f.endsWith(".py"));

  const parts = [];
  if (hasSource) parts.push("source code changes");
  if (hasConfig) parts.push("configuration changes");
  if (parts.length === 0) parts.push("other file changes");

  return `Includes ${parts.join(" and ")}.`;
}