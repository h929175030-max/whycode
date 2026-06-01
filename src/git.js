import { execSync } from "node:child_process";

export function getGitDiff() {
  if (!hasGitRepo()) {
    throw new Error("Not a git repository. Run whycode inside a git project.");
  }

  try {
    const diff = execSync("git diff HEAD~1 HEAD", {
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024,
    });
    return diff;
  } catch {
    throw new Error("Not enough commits. This repository has only one commit.");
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