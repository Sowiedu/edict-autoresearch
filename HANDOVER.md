# HANDOVER.md — Edict Meta-Research

> Context document for an AI agent picking up this project cold.

## What This Is

An autonomous research harness inspired by [Karpathy's autoresearch](https://github.com/karpathy/autoresearch). It iterates on a **single prompt file** (`genome.md`) to minimize token cost and round-trips when an LLM writes programs in [Edict](https://github.com/Sowiedu/Edict) — a programming language designed exclusively for AI agents where programs are JSON ASTs.

## How It Works

```
Researcher Agent (you, running in Claude Code)
    │ modifies genome.md (the ONLY mutable file)
    │ runs: npx tsx src/harness.ts
    ▼
Harness
    │ For each of 10 challenge tasks:
    │   1. Sends genome.md (system prompt) + task to Claude API
    │   2. Worker LLM produces a JSON AST
    │   3. Runs it through Edict: check() → compile() → run()
    │   4. If errors → feeds structured errors back (multi-turn)
    │   5. Measures tokens + round-trips
    ▼
results.jsonl  ←  append one ExperimentResult per run
```

**Metric**: `cost = total_tokens + (round_trips × 500)`. Lower is better.

**Keep/discard**: After each run, if cost improved → keep (git branch advances). If worse → `git reset --hard HEAD~1` (discard).

## Key Files

| File | Role | Mutable? |
|---|---|---|
| `genome.md` | System prompt given to the worker LLM | **YES — this is what gets optimized** |
| `program.md` | Instructions for the researcher agent (the outer loop) | No |
| `challenges/*.json` | 10 fixed benchmark tasks (difficulty 1-5) | No |
| `src/harness.ts` | Benchmark runner — CLI entry point | No |
| `src/worker.ts` | Claude API client + JSON extraction | No |
| `src/metrics.ts` | Cost computation + summary table | No |
| `src/types.ts` | TypeScript interfaces | No |
| `results.jsonl` | Experiment log (git-ignored, accumulates across runs) | Auto |

## Dependencies

- **`edict-lang`** (latest from npm) — the Edict compiler as a library. Provides `check()`, `compile()`, `run()`.
- **`@anthropic-ai/sdk`** — Claude API client. Requires `ANTHROPIC_API_KEY` env var.

## Commands

```bash
npm run bench:dry              # Validate structure, no API calls
npm run bench                  # Full 10-challenge benchmark (needs API key)
npm run bench:one -- fibonacci # Single challenge
```

## The 10 Challenges

| # | ID | What it tests | Difficulty |
|---|---|---|---|
| 01 | hello-world | Module structure, print, io effect | 1 |
| 02 | fibonacci | Recursion, if/else, pure effect | 2 |
| 03 | factorial | Recursion + pre-contract (Z3) | 3 |
| 04 | sum-array | Array builtins, loops | 2 |
| 05 | records | Record type, construction, field access | 3 |
| 06 | pattern-matching | Enum + match expression | 3 |
| 07 | effects | Pure vs io separation | 3 |
| 08 | contracts | Pre/postconditions verified by Z3 | 4 |
| 09 | multi-function | Multiple fns calling each other | 2 |
| 10 | composition | Records + enums + matching + contracts | 5 |

## Current State (as of 2026-03-13)

- ✅ All source files written, TypeScript compiles cleanly
- ✅ Dry run validates all 10 challenges
- ✅ Git initialized with initial commit (`55baba5`)
- ⬜ Not yet pushed to GitHub
- ⬜ No baseline run yet (needs `ANTHROPIC_API_KEY`)
- ⬜ No researcher iterations yet

## What To Do Next

1. **Push to GitHub** (if not already done):
   ```bash
   git remote add origin <url>
   git push -u origin main
   ```

2. **Run baseline**:
   ```bash
   export ANTHROPIC_API_KEY=sk-ant-...
   npm run bench
   ```

3. **Start the autonomous loop**: Read `program.md` — it has the full researcher instructions. The loop is: modify `genome.md` → run harness → keep if cost improved, discard if not → repeat forever.

## Design Decisions

- **Single genome file** (not multiple config files) — mirrors autoresearch's single `train.py` constraint. One knob to turn per experiment.
- **Multi-turn worker conversations** — within a single challenge, the worker sees its previous attempts and compiler errors. More token-efficient (system prompt sent once) and more realistic. Conversation resets between challenges.
- **Structured errors passed directly** — no intermediary "error format" layer. Edict's structured JSON errors ARE the interface, per its design philosophy.
- **`edict-lang: "latest"`** — always uses the newest published version of the Edict compiler.
- **results.jsonl is git-ignored** — survives `git reset --hard` discards, so the full experiment history is preserved even when bad mutations are reverted.

## Edict Crash Course (for context)

Edict programs are **JSON ASTs** — no text syntax, no parser. The compiler pipeline:
1. **Validate** — structural AST validation
2. **Resolve** — name resolution (with Levenshtein suggestions)
3. **Type check** — bidirectional type inference
4. **Effect check** — call-graph effect propagation
5. **Contract verify** — Z3 SMT proving of pre/post conditions
6. **Codegen** — WASM via binaryen
7. **Run** — WASM execution in a worker thread

All errors are structured JSON with `nodeId`, `expected`/`actual`, `candidates`. Designed for agent self-repair with zero human interpretation needed.

The `genome.md` file is what teaches the worker LLM how to produce correct Edict ASTs. The researcher's job is to make that prompt as efficient as possible.
