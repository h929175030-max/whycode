#!/usr/bin/env node

import { getGitDiff, getGitLog } from "./git.js";

const diff = getGitDiff();
const log = getGitLog();

process.stdout.write("\n=== WhyCode v0 ===\n\n");

process.stdout.write("COMMIT INFO:\n");
process.stdout.write(log || "(no commit message)");
process.stdout.write("\n\n");

process.stdout.write("DIFF:\n");
process.stdout.write(diff || "(empty diff)");
process.stdout.write("\n");