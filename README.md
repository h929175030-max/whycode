# WhyCode

> **Understand every commit. Not just what changed — but why.**

[![npm version](https://img.shields.io/npm/v/why-code.svg)](https://www.npmjs.com/package/why-code)
[![Node.js >=18](https://img.shields.io/badge/node-%3E%3D18-green.svg)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Zero dependencies](https://img.shields.io/badge/dependencies-zero-brightgreen.svg)](#tech-stack)

---

You just joined a team. You pull the repo. You run `git log`. You see:

```
a3f2c1d  fix: handle edge case
7b2e4f1  refactor: cleanup
9c1d3a2  temp: wip
```

**What edge case? What cleanup? What WIP?**

WhyCode reads your git diff and explains it — in plain language, structured as **WHAT / WHY / RISK / IMPACT**.

No more staring at diffs wondering what the original author was thinking.

---

## 5-Second Demo

```bash
# No install. Works immediately in any git repo.
npx why-code
```

```
🦊  WhyCode v0.1.0
──────────────────────────────

⚙️  WHAT
   Added null-check for expired subscription objects before
   processing payment.

💡  WHY
   Users with lapsed subscriptions were hitting a TypeError when
   the system tried to charge a null reference. This was causing
   500 errors in production.

⚠️  RISK
   Low

📦  IMPACT
   Affects 1 file(s). Includes source code changes.

📊  CONFIDENCE
   High

──────────────────────────────
✓  saved to .whycode/latest.md
✓  archived to .whycode/history/
```

---

## Before vs After

| Scenario | Without WhyCode | With WhyCode |
|---|---|---|
| **Joining a new codebase** | Stare at diffs, guess intent | Understand *why* in seconds |
| **Reviewing a PR** | Read 2,000 lines of diff | Get a structured summary |
| **Debugging production** | "Who changed this and why?" | Search `.whycode/history/` |
| **Coming back from vacation** | Forget what you did 3 weeks ago | Every decision is recorded |

---

## Quick Start

```bash
# One-time use — no install needed
npx why-code

# Global install
npm install -g why-code
why-code

# With AI (recommended)
export DEEPSEEK_API_KEY=sk-xxx   # DeepSeek — fast & cheap
export OPENAI_API_KEY=sk-xxx    # OpenAI — GPT-4o mini
npx why-code
```

Works in any git repository. No config files. No account required.

> **Zero-config mode:** Runs immediately with rule-based analysis. Add an API key for full AI-powered reasoning.

---

## How It Works

```
git diff HEAD~1 → HEAD
        │
        ▼
┌──────────────────┐    ┌─────────────────────┐
│  DeepSeek / GPT  │ or │  Rule-based Parser  │
│  (if API key)    │    │  (zero-config mode) │
└────────┬─────────┘    └──────────┬──────────┘
         │                         │
         ▼                         ▼
┌─────────────────────────────────────────────┐
│         Structured Report                   │
│   WHAT / WHY / RISK / IMPACT / CONFIDENCE    │
└─────────────────────────────────────────────┘
         │
         ├──→ Terminal output (colored)
         ├──→ .whycode/latest.md
         └──→ .whycode/history/YYYY-MM-DDTH...
```

---

## Features

- 🦊 **AI-powered analysis** — understands the *reasoning* behind code changes
- ⚙️ **Zero config** — works immediately; add an API key for real AI
- 🔑 **DeepSeek + OpenAI** — choose your provider via environment variable
- 📁 **Local history** — every report auto-saved, searchable forever
- 🪶 **Zero dependencies** — pure Node.js, no framework bloat
- 📋 **Structured output** — WHAT / WHY / RISK / IMPACT / CONFIDENCE, every time
- 🛡️ **Graceful fallback** — API fails? Falls back to rule-based analysis. Never crashes.

---

## CLI Options

```bash
npx why-code              # Analyze HEAD~1 → HEAD
why-code --help           # Show help
```

---

## Use Cases

**Code review:** Instead of reading 2,000 lines of diff, get a 5-line structured summary.

**Onboarding:** Understand a new codebase in minutes by running `why-code` on recent commits.

**Debugging:** When production breaks, check `.whycode/history/` to see exactly what changed and why.

**Team communication:** Share `.whycode/latest.md` as a commit summary for your team.

---

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | Node.js 18+ (ESM) | Native `fetch`, top-level await |
| Git | `child_process` | Zero dependencies |
| AI | DeepSeek / OpenAI API | BYO key, no vendor lock-in |
| Storage | Local `fs` | No database needed |
| Dependencies | **Zero** | Installs in 1 second |

---

## License

[MIT](LICENSE)