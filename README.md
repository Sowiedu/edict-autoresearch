# edict-autoresearch

Autonomous research system that iterates on Edict's agent-facing prompt to minimize token cost and round-trips when LLMs write Edict programs.

Inspired by [Karpathy's autoresearch](https://github.com/karpathy/autoresearch) — same architecture: one file to modify, fixed evaluation, metric-driven keep/discard loop.

## How It Works

```
Researcher Agent (Claude in Claude Code)
    │ modifies genome.md
    │ runs harness
    ▼
Harness (harness.ts)
    │ For each of 10 challenges:
    │   genome.md + task → Worker LLM → JSON AST → Edict check/compile/run
    ▼
results.jsonl  ←  metrics (tokens, round-trips, success rate)
```

1. **genome.md** — the single prompt artifact being optimized (system prompt for the worker LLM)
2. **Worker LLM** — a fresh Claude session that tries to write Edict programs given the genome
3. **Harness** — connects them, runs the Edict compiler pipeline, measures everything
4. **Researcher** — the outer loop: modify genome.md → run harness → keep if improved, discard if not

## Metric

```
cost = total_tokens + (round_trips × 500)
```

Lower is better.

## Quick Start

```bash
# Install
npm install

# Dry run (no API calls, validates structure)
npm run bench:dry

# Full benchmark (requires ANTHROPIC_API_KEY)
export ANTHROPIC_API_KEY=sk-ant-...
npm run bench

# Single challenge
npm run bench:one -- fibonacci
```

## Running the Researcher

1. Open this repo in Claude Code (or similar)
2. Tell the agent: "Read program.md and start"
3. Walk away — it runs autonomously

## Challenges

10 fixed benchmark tasks spanning Edict's features:

| # | Challenge | Difficulty |
|---|---|---|
| 01 | Hello World | ⭐ |
| 02 | Fibonacci | ⭐⭐ |
| 03 | Factorial (contracts) | ⭐⭐⭐ |
| 04 | Array Sum | ⭐⭐ |
| 05 | Records | ⭐⭐⭐ |
| 06 | Pattern Matching | ⭐⭐⭐ |
| 07 | Effects | ⭐⭐⭐ |
| 08 | Contracts | ⭐⭐⭐⭐ |
| 09 | Multi-Function | ⭐⭐ |
| 10 | Composition | ⭐⭐⭐⭐⭐ |

## Dependencies

- [`edict-lang`](https://www.npmjs.com/package/edict-lang) — the Edict compiler (always latest)
- [`@anthropic-ai/sdk`](https://www.npmjs.com/package/@anthropic-ai/sdk) — Claude API client
