// =============================================================================
// Worker — Claude API multi-turn interaction
// =============================================================================

import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";

export interface WorkerRound {
  content: string;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Run a single round of conversation with the worker LLM.
 *
 * The system prompt (genome.md) is sent once per challenge.
 * Round-trips accumulate as turns in the `messages` array —
 * the worker sees its previous attempts and the compiler's
 * error responses. The conversation resets between challenges.
 */
export async function callWorker(
  client: Anthropic,
  model: string,
  systemPrompt: string,
  messages: MessageParam[],
): Promise<WorkerRound> {
  const response = await client.messages.create({
    model,
    max_tokens: 8192,
    system: systemPrompt,
    messages,
  });

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  return {
    content: text,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}

/**
 * Extract a JSON object or array from LLM output.
 *
 * Strategy (in order):
 * 1. Try JSON.parse on the entire response
 * 2. Extract content between first { and last }
 * 3. Extract content between first [ and last ]
 * 4. Look for triple-backtick fenced JSON block
 * 5. Return null if nothing works
 */
export function extractJson(text: string): unknown | null {
  // Strategy 1: direct parse
  try {
    return JSON.parse(text);
  } catch {
    // continue
  }

  // Strategy 2: extract { ... }
  const objStart = text.indexOf("{");
  const objEnd = text.lastIndexOf("}");
  if (objStart !== -1 && objEnd > objStart) {
    try {
      return JSON.parse(text.slice(objStart, objEnd + 1));
    } catch {
      // continue
    }
  }

  // Strategy 3: extract [ ... ]
  const arrStart = text.indexOf("[");
  const arrEnd = text.lastIndexOf("]");
  if (arrStart !== -1 && arrEnd > arrStart) {
    try {
      return JSON.parse(text.slice(arrStart, arrEnd + 1));
    } catch {
      // continue
    }
  }

  // Strategy 4: fenced code block
  const fenceMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)\n```/);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1]!);
    } catch {
      // continue
    }
  }

  return null;
}
