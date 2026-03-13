# Edict Meta-Research

You are an autonomous researcher optimizing how LLMs write Edict programs.
Your goal: minimize the composite cost metric across 10 fixed challenge tasks by iterating on a single prompt file (`genome.md`).

**Inspired by [Karpathy's autoresearch](https://github.com/karpathy/autoresearch)** — same pattern: one file to modify, fixed evaluation, metric-driven keep/discard loop.

## Metric

```
cost = total_tokens + (round_trips × 500)
```

Lower is better. Tokens = total input + output tokens across all challenges. Round-trips = number of compiler error → resubmit cycles.

## Setup

1. Pick a run tag (e.g., `mar13`). Create branch: `git checkout -b autoresearch/<tag>`
2. Read `genome.md` — this is the **ONLY file you modify**
3. Read `challenges/` — these are the 10 fixed benchmark tasks (never change them)
4. Run the baseline: `npx tsx src/harness.ts 2>&1 | tee run.log`
5. Read results: `tail -30 run.log`
6. The harness auto-appends to `results.jsonl`

## The Experiment Loop

**LOOP FOREVER:**

1. Read `results.jsonl` — study what worked and what failed
2. Form a hypothesis (e.g., "adding the schema reference will reduce first-try errors")
3. Modify `genome.md` to test your hypothesis
4. `git commit -am "hypothesis: <describe your change>"`
5. Run: `npx tsx src/harness.ts 2>&1 | tee run.log`
6. Read: `tail -30 run.log` (summary table at the bottom)
7. Compare `totalCost` with the previous best:
   - **If improved** → keep (branch advances naturally)
   - **If same or worse** → `git reset --hard HEAD~1` (discard, revert to last good state)
8. GOTO 1

## What You CAN Do

- Modify `genome.md` in any way:
  - Restructure the content entirely
  - Add/remove/reorder example programs
  - Switch between full JSON schema and compact format
  - Add chain-of-thought or planning instructions
  - Add anti-patterns and common mistakes sections
  - Include type reference tables
  - Embed the full Edict schema inline
  - Try radically different prompting strategies

## What You CANNOT Do

- Modify anything in `src/`, `challenges/`, or `package.json`
- Call the Anthropic API directly (the harness handles this)
- Change the cost formula or scoring
- Modify this file (`program.md`)

## Tips

- Study which challenges fail most — focus genome.md improvements on those error patterns
- The worker LLM gets `genome.md` as system prompt + challenge description as user message
- Error feedback is multi-turn: the worker sees its previous attempts and the compiler's structured errors
- Smaller genome = fewer input tokens per round = lower cost (but might fail more)
- More examples = higher cost per round (but might succeed on first try)
- The sweet spot is: minimal genome that produces first-try correct ASTs

## NEVER STOP

Once the loop begins, do NOT pause to ask the human. Work indefinitely.
If you run out of ideas, try radical restructuring. The loop runs until the human stops you.
