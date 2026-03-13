// =============================================================================
// Types — Shared type definitions for the meta-research harness
// =============================================================================

/** A fixed benchmark challenge (never modified by the researcher) */
export interface Challenge {
  id: string;
  description: string;
  expectedOutput: string;
  constraints: {
    maxRoundTrips: number;
    tokenBudget: number;
  };
  difficulty: number;
}

/** Result of running one challenge with the current genome */
export interface ChallengeResult {
  challengeId: string;
  difficulty: number;
  status: "success" | "fail_budget" | "fail_rounds" | "fail_output" | "crash";
  roundTrips: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  astBytes: number;
  wallTimeMs: number;
  errorsEncountered: string[];
  actualOutput?: string;
}

/** Aggregate result logged to results.jsonl */
export interface ExperimentResult {
  timestamp: string;
  challengeResults: ChallengeResult[];
  summary: {
    successRate: number;
    totalCost: number;
    avgRoundTrips: number;
    totalTokens: number;
    avgAstBytes: number;
  };
}

/** Configuration (from CLI args or defaults) */
export interface HarnessConfig {
  model: string;
  roundTripPenalty: number;
  dryRun: boolean;
  challengeFilter?: string;
}
