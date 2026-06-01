const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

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
    '  "impact": ""',
    '}',
  ].join("\n");
}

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
  });

  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

function parseJsonResponse(text) {
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "").trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function mockAnalyze(diff, commitMessage) {
  const files = parseChangedFiles(diff);
  return {
    what: `This commit modifies ${files.length} file(s): ${files.join(", ")}.`,
    why: commitMessage
      ? `Based on the commit message: "${commitMessage.trim()}"`
      : "No commit message provided. The changes appear to be code modifications.",
    risk: files.length > 5 ? "High" : files.length > 2 ? "Medium" : "Low",
    impact: `Affects ${files.length} file(s). ${getImpactDetail(files)}`,
    confidence: "Low",
  };
}

export async function analyzeCodeChange(diff, commitMessage) {
  const config = getConfig();

  if (!config) {
    return mockAnalyze(diff, commitMessage);
  }

  try {
    const prompt = buildPrompt(diff, commitMessage);
    const raw = await callLLM(prompt);
    const parsed = parseJsonResponse(raw);

    if (parsed && parsed.what && parsed.why && parsed.risk && parsed.impact) {
      parsed.confidence = "High";
      return parsed;
    }

    const fallback = mockAnalyze(diff, commitMessage);
    fallback.confidence = "Low (parse failed)";
    return fallback;
  } catch {
    const fallback = mockAnalyze(diff, commitMessage);
    fallback.confidence = "Low (API error)";
    return fallback;
  }
}

function parseChangedFiles(diff) {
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