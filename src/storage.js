import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const whycodeDir = join(process.cwd(), ".whycode");
const historyDir = join(whycodeDir, "history");

export function ensureDirs() {
  mkdirSync(historyDir, { recursive: true });
}

export function writeLatest(markdown) {
  const path = join(whycodeDir, "latest.md");
  writeFileSync(path, markdown, "utf-8");
  return path;
}

export function writeHistory(markdown) {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(historyDir, `${ts}.md`);
  writeFileSync(path, markdown, "utf-8");
  return path;
}