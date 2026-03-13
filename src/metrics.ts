// =============================================================================
// Metrics — Cost computation and summary table rendering
// =============================================================================

import type { ChallengeResult } from "./types.js";

/**
 * Compute composite cost: total_tokens + (round_trips × penalty).
 * Lower is better. Penalty default 500 ≈ cost of one error response cycle.
 */
export function computeCost(
  totalTokens: number,
  roundTrips: number,
  penalty: number = 500,
): number {
  return totalTokens + roundTrips * penalty;
}

/**
 * Compute per-challenge cost.
 */
export function challengeCost(r: ChallengeResult, penalty: number): number {
  return computeCost(r.totalInputTokens + r.totalOutputTokens, r.roundTrips, penalty);
}

/**
 * Compute aggregate summary from individual challenge results.
 */
export function computeSummary(
  results: ChallengeResult[],
  penalty: number,
): {
  successRate: number;
  totalCost: number;
  avgRoundTrips: number;
  totalTokens: number;
  avgAstBytes: number;
} {
  const succeeded = results.filter((r) => r.status === "success").length;
  const totalTokens = results.reduce(
    (sum, r) => sum + r.totalInputTokens + r.totalOutputTokens,
    0,
  );
  const totalRoundTrips = results.reduce((sum, r) => sum + r.roundTrips, 0);
  const totalAstBytes = results.reduce((sum, r) => sum + r.astBytes, 0);
  const totalCost = results.reduce((sum, r) => sum + challengeCost(r, penalty), 0);

  return {
    successRate: results.length > 0 ? succeeded / results.length : 0,
    totalCost,
    avgRoundTrips: results.length > 0 ? totalRoundTrips / results.length : 0,
    totalTokens,
    avgAstBytes: results.length > 0 ? totalAstBytes / results.length : 0,
  };
}

/**
 * Print a summary table to stdout.
 */
export function printSummaryTable(
  results: ChallengeResult[],
  penalty: number,
): void {
  const colWidths = { id: 20, status: 12, rounds: 8, tokens: 10, ast: 10, cost: 10 };

  const hr =
    "-".repeat(colWidths.id) +
    "-+-" +
    "-".repeat(colWidths.status) +
    "-+-" +
    "-".repeat(colWidths.rounds) +
    "-+-" +
    "-".repeat(colWidths.tokens) +
    "-+-" +
    "-".repeat(colWidths.ast) +
    "-+-" +
    "-".repeat(colWidths.cost);

  const header = [
    "Challenge".padEnd(colWidths.id),
    "Status".padEnd(colWidths.status),
    "Rounds".padStart(colWidths.rounds),
    "Tokens".padStart(colWidths.tokens),
    "AST Bytes".padStart(colWidths.ast),
    "Cost".padStart(colWidths.cost),
  ].join(" | ");

  console.log("");
  console.log(header);
  console.log(hr);

  for (const r of results) {
    const tokens = r.totalInputTokens + r.totalOutputTokens;
    const cost = challengeCost(r, penalty);
    const row = [
      r.challengeId.padEnd(colWidths.id),
      r.status.padEnd(colWidths.status),
      String(r.roundTrips).padStart(colWidths.rounds),
      String(tokens).padStart(colWidths.tokens),
      String(r.astBytes).padStart(colWidths.ast),
      String(cost).padStart(colWidths.cost),
    ].join(" | ");
    console.log(row);
  }

  console.log(hr);

  // Totals row
  const summary = computeSummary(results, penalty);
  const succeeded = results.filter((r) => r.status === "success").length;
  const totalRow = [
    "TOTAL".padEnd(colWidths.id),
    `${succeeded}/${results.length}`.padEnd(colWidths.status),
    summary.avgRoundTrips.toFixed(1).padStart(colWidths.rounds),
    String(summary.totalTokens).padStart(colWidths.tokens),
    summary.avgAstBytes.toFixed(0).padStart(colWidths.ast),
    String(summary.totalCost).padStart(colWidths.cost),
  ].join(" | ");
  console.log(totalRow);
  console.log("");
}
