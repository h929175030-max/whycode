import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function getWhycodeDir() {
  return join(process.cwd(), ".whycode");
}

function getHistoryDir() {
  return join(getWhycodeDir(), "history");
}

export function ensureDirs() {
  mkdirSync(getHistoryDir(), { recursive: true });
}

export function writeLatest(markdown) {
  const path = join(getWhycodeDir(), "latest.md");
  writeFileSync(path, markdown, "utf-8");
  return path;
}

export function writeHistory(markdown) {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(getHistoryDir(), `${ts}.md`);
  writeFileSync(path, markdown, "utf-8");
  return path;
}