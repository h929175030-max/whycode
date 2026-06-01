import { execSync } from "node:child_process";

export function hasGitRepo() {
  try {
    execSync("git rev-parse --git-dir", { encoding: "utf-8" });
    return true;
  } catch {
    return false;
  }
}

export function getGitDiff(scope) {
  if (!hasGitRepo()) {
    throw new Error("Not a git repository. Run whycode inside a git project.");
  }

  const cmd = buildDiffCommand(scope);
  try {
    const diff = execSync(cmd, {
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024,
    });
    return diff;
  } catch (err) {
    if (scope.commit) {
      throw new Error(`Commit ${scope.commit} not found in this repository.`);
    }
    if (scope.range) {
      throw new Error(`Invalid range: ${scope.range.from}..${scope.range.to}. Make sure both refs exist.`);
    }
    if (scope.last) {
      throw new Error(`Not enough commits. This repository has fewer than ${scope.last} commit(s).`);
    }
    if (scope.staged || scope.working) {
      return "";
    }
    throw new Error("Not enough commits. This repository has only one commit.");
  }
}

function buildDiffCommand(scope) {
  if (scope.staged) return "git diff --cached";
  if (scope.working) return "git diff";
  if (scope.commit) return `git diff ${scope.commit}~1 ${scope.commit}`;
  if (scope.range) return `git diff ${scope.range.from} ${scope.range.to}`;
  if (scope.last) return `git diff HEAD~${scope.last} HEAD`;
  return "git diff HEAD~1 HEAD";
}

export function getGitLog(scope) {
  const cmd = buildLogCommand(scope);
  try {
    return execSync(cmd, { encoding: "utf-8" });
  } catch {
    return "";
  }
}

function buildLogCommand(scope) {
  if (scope.staged || scope.working) return 'git log -1 --pretty=format:"%H%n%s%n%b"';
  if (scope.commit) return `git log ${scope.commit} -1 --pretty=format:"%H%n%s%n%b"`;
  if (scope.range) return `git log ${scope.range.from}..${scope.range.to} --pretty=format:"%H%n%s%n%b"`;
  if (scope.last) return `git log HEAD~${scope.last}..HEAD --pretty=format:"%H%n%s%n%b"`;
  return 'git log HEAD~1 HEAD --pretty=format:"%H%n%s%n%b"';
}

export function getCommitHash(scope) {
  const cmd = buildHashCommand(scope);
  try {
    return execSync(cmd, { encoding: "utf-8" }).trim();
  } catch {
    return "unknown";
  }
}

function buildHashCommand(scope) {
  if (scope.staged || scope.working) return "git rev-parse HEAD";
  if (scope.commit) return `git rev-parse ${scope.commit}`;
  if (scope.range) return `git rev-parse ${scope.range.to}`;
  if (scope.last) return "git rev-parse HEAD";
  return "git rev-parse HEAD";
}