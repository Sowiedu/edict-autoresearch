// =============================================================================
// Harness — Benchmark runner for the Edict meta-research system
// =============================================================================
//
// Runs each challenge against the current genome.md, measuring token cost
// and round-trips. Outputs a summary table and appends to results.jsonl.
//
// Usage:
//   npx tsx src/harness.ts                    # full benchmark
//   npx tsx src/harness.ts --dry-run          # validate without API calls
//   npx tsx src/harness.ts --challenge fib    # run one challenge
//   npx tsx src/harness.ts --model <model>    # override model
//   npx tsx src/harness.ts --penalty 1000     # override round-trip penalty

import { readFileSync, readdirSync, appendFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";

import type { Challenge, ChallengeResult, ExperimentResult, HarnessConfig } from "./types.js";
import { computeSummary, printSummaryTable } from "./metrics.js";
import { callWorker, extractJson } from "./worker.js";

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

function parseArgs(): HarnessConfig {
  const args = process.argv.slice(2);
  const config: HarnessConfig = {
    model: "claude-sonnet-4-20250514",
    roundTripPenalty: 500,
    dryRun: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--dry-run":
        config.dryRun = true;
        break;
      case "--challenge":
        config.challengeFilter = args[++i];
        break;
      case "--model":
        config.model = args[++i]!;
        break;
      case "--penalty":
        config.roundTripPenalty = parseInt(args[++i]!, 10);
        break;
    }
  }

  return config;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = resolve(__dirname, "..");

function loadGenome(): string {
  const genomePath = resolve(PROJECT_ROOT, "genome.md");
  try {
    return readFileSync(genomePath, "utf-8");
  } catch {
    console.error(`Error: genome.md not found at ${genomePath}`);
    process.exit(1);
  }
}

function loadChallenges(filter?: string): Challenge[] {
  const dir = resolve(PROJECT_ROOT, "challenges");
  let files: string[];
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort();
  } catch {
    console.error(`Error: challenges/ directory not found at ${dir}`);
    process.exit(1);
  }

  const challenges: Challenge[] = [];
  for (const file of files) {
    const content = readFileSync(resolve(dir, file), "utf-8");
    const challenge = JSON.parse(content) as Challenge;
    if (filter && !challenge.id.includes(filter)) continue;
    challenges.push(challenge);
  }

  if (challenges.length === 0) {
    console.error(
      filter
        ? `Error: no challenges matching "${filter}"`
        : "Error: no challenge files found",
    );
    process.exit(1);
  }

  return challenges;
}

// ---------------------------------------------------------------------------
// Edict pipeline (dynamic import so dry-run works without edict-lang)
// ---------------------------------------------------------------------------

async function loadEdictPipeline() {
  const edict = await import("edict-lang");
  return {
    check: edict.check as (ast: unknown) => Promise<{
      ok: boolean;
      errors: unknown[];
      module?: unknown;
      typeInfo?: unknown;
    }>,
    compile: (module: unknown, opts?: { typeInfo?: unknown }) => {
      return edict.compile(module as any, opts as any) as {
        ok: boolean;
        errors: unknown[];
        wasm?: Uint8Array;
      };
    },
    run: async (wasm: Uint8Array, timeoutMs?: number) => {
      const result = await edict.run(wasm, "main", { timeoutMs: timeoutMs ?? 15000 }) as {
        output: string;
        exitCode: number;
        error?: string;
      };
      return result;
    },
  };
}

// ---------------------------------------------------------------------------
// Run one challenge
// ---------------------------------------------------------------------------

async function runChallenge(
  challenge: Challenge,
  genome: string,
  client: Anthropic,
  pipeline: Awaited<ReturnType<typeof loadEdictPipeline>>,
  config: HarnessConfig,
): Promise<ChallengeResult> {
  const startTime = Date.now();
  const errorsEncountered = new Set<string>();
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let roundTrips = 0;
  let lastAst: unknown = null;

  // Build multi-turn conversation
  const messages: MessageParam[] = [
    {
      role: "user",
      content: `Write an Edict program that accomplishes the following task:\n\n${challenge.description}\n\nRespond with ONLY the JSON AST. No explanation, no markdown fences — just the raw JSON object.`,
    },
  ];

  const { maxRoundTrips, tokenBudget } = challenge.constraints;

  for (let round = 0; round <= maxRoundTrips; round++) {
    // Call worker
    let workerResult;
    try {
      workerResult = await callWorker(client, config.model, genome, messages);
    } catch (err) {
      console.error(`  [${challenge.id}] API error: ${err}`);
      return makeResult(challenge, "crash", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime);
    }

    totalInputTokens += workerResult.inputTokens;
    totalOutputTokens += workerResult.outputTokens;
    roundTrips = round + 1;

    // Check token budget
    if (totalInputTokens + totalOutputTokens > tokenBudget) {
      return makeResult(challenge, "fail_budget", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime);
    }

    // Extract JSON from response
    const ast = extractJson(workerResult.content);
    if (ast === null) {
      // Invalid JSON — feed back as an error
      messages.push({ role: "assistant", content: workerResult.content });
      messages.push({
        role: "user",
        content: "Your response was not valid JSON. Please respond with ONLY a valid JSON AST object. No explanation, no markdown — just JSON.",
      });
      errorsEncountered.add("invalid_json");
      continue;
    }

    lastAst = ast;

    // Run through Edict pipeline: check
    const checkResult = await pipeline.check(ast);
    if (!checkResult.ok) {
      // Collect error types
      for (const err of checkResult.errors) {
        const errorType = (err as Record<string, unknown>).error as string;
        if (errorType) errorsEncountered.add(errorType);
      }

      // Check if we've hit the round limit
      if (round >= maxRoundTrips) {
        return makeResult(challenge, "fail_rounds", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime);
      }

      // Feed errors back to worker
      messages.push({ role: "assistant", content: workerResult.content });
      messages.push({
        role: "user",
        content: `The Edict compiler returned ${checkResult.errors.length} error(s):\n\n${JSON.stringify(checkResult.errors, null, 2)}\n\nFix the errors in the AST and respond with ONLY the corrected JSON. No explanation.`,
      });
      continue;
    }

    // Compile
    const compileResult = pipeline.compile(checkResult.module!, {
      typeInfo: checkResult.typeInfo,
    });
    if (!compileResult.ok) {
      for (const err of compileResult.errors) {
        const errorType = (err as Record<string, unknown>).error as string;
        if (errorType) errorsEncountered.add(errorType);
      }
      return makeResult(challenge, "crash", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime);
    }

    // Run
    let runResult;
    try {
      runResult = await pipeline.run(compileResult.wasm!, 10000);
    } catch {
      return makeResult(challenge, "crash", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime);
    }

    if (runResult.exitCode !== 0 || runResult.error) {
      errorsEncountered.add("runtime_error");
      return makeResult(challenge, "crash", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime);
    }

    // Compare output
    const actual = (runResult.output ?? "").trim();
    const expected = challenge.expectedOutput.trim();
    if (actual === expected) {
      return makeResult(challenge, "success", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime, actual);
    } else {
      return makeResult(challenge, "fail_output", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime, actual);
    }
  }

  // Should not reach here, but safety net
  return makeResult(challenge, "fail_rounds", roundTrips, totalInputTokens, totalOutputTokens, lastAst, errorsEncountered, startTime);
}

function makeResult(
  challenge: Challenge,
  status: ChallengeResult["status"],
  roundTrips: number,
  totalInputTokens: number,
  totalOutputTokens: number,
  ast: unknown,
  errorsEncountered: Set<string>,
  startTime: number,
  actualOutput?: string,
): ChallengeResult {
  return {
    challengeId: challenge.id,
    difficulty: challenge.difficulty,
    status,
    roundTrips,
    totalInputTokens,
    totalOutputTokens,
    astBytes: ast ? JSON.stringify(ast).length : 0,
    wallTimeMs: Date.now() - startTime,
    errorsEncountered: [...errorsEncountered],
    actualOutput,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const config = parseArgs();
  const genome = loadGenome();
  const challenges = loadChallenges(config.challengeFilter);

  console.log(`Edict Meta-Research Harness`);
  console.log(`  Model:     ${config.model}`);
  console.log(`  Genome:    ${genome.length} chars`);
  console.log(`  Challenges: ${challenges.length}`);
  console.log(`  Penalty:   ${config.roundTripPenalty}`);
  console.log(`  Dry run:   ${config.dryRun}`);
  console.log("");

  if (config.dryRun) {
    console.log("Dry run — validating structure:");
    for (const c of challenges) {
      console.log(`  ✓ ${c.id} (difficulty ${c.difficulty}, budget ${c.constraints.tokenBudget} tokens, max ${c.constraints.maxRoundTrips} rounds)`);
    }
    console.log("\nAll challenges loaded. Genome parsed. Pipeline import skipped.");
    console.log("Ready for a real run — set ANTHROPIC_API_KEY and remove --dry-run.");
    return;
  }

  // Validate API key
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("Error: ANTHROPIC_API_KEY not set. Export it and try again.");
    process.exit(1);
  }

  const client = new Anthropic({ apiKey });
  const pipeline = await loadEdictPipeline();

  console.log("Running challenges...\n");

  const results: ChallengeResult[] = [];
  for (const challenge of challenges) {
    process.stdout.write(`  ${challenge.id}...`);
    const result = await runChallenge(challenge, genome, client, pipeline, config);
    results.push(result);

    const statusIcon = result.status === "success" ? "✓" : "✗";
    console.log(
      ` ${statusIcon} ${result.status} (${result.roundTrips} rounds, ${result.totalInputTokens + result.totalOutputTokens} tokens)`,
    );
  }

  // Print summary
  printSummaryTable(results, config.roundTripPenalty);

  // Append to results.jsonl
  const summary = computeSummary(results, config.roundTripPenalty);
  const experiment: ExperimentResult = {
    timestamp: new Date().toISOString(),
    challengeResults: results,
    summary,
  };

  const resultsPath = resolve(PROJECT_ROOT, "results.jsonl");
  appendFileSync(resultsPath, JSON.stringify(experiment) + "\n");
  console.log(`Results appended to ${resultsPath}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
