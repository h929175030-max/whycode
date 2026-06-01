import { execSync } from "node:child_process";

export function getGitDiff() {
  try {
    const diff = execSync("git diff HEAD~1 HEAD", {
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024,
    });
    return diff;
  } catch {
    console.error("Error: unable to get git diff. Make sure you're in a git repository with at least one commit.");
    process.exit(1);
  }
}

export function getGitLog() {
  try {
    const log = execSync('git log HEAD~1 HEAD --pretty=format:"%s%n%b"', {
      encoding: "utf-8",
    });
    return log;
  } catch {
    return "";
  }
}

export function hasGitRepo() {
  try {
    execSync("git rev-parse --git-dir", { encoding: "utf-8" });
    return true;
  } catch {
    return false;
  }
}