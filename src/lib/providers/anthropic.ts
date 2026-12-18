import type { ProviderSnapshot } from "@/lib/types";

type InvocationResult = {
  outputText: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
};

type RubricJudgeResult = InvocationResult & {
  score: number | null;
  reasoning: string;
};

const ANTHROPIC_RATE_LOOKUP: Array<{
  match: RegExp;
  inputCostPer1M: number;
  outputCostPer1M: number;
}> = [
  { match: /claude-haiku-4-5/i, inputCostPer1M: 0.80, outputCostPer1M: 4.0 },
  { match: /claude-sonnet-4/i, inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
  { match: /claude-opus-4/i, inputCostPer1M: 15.0, outputCostPer1M: 75.0 },
  { match: /claude-3-5-haiku/i, inputCostPer1M: 0.80, outputCostPer1M: 4.0 },
  { match: /claude-3-5-sonnet/i, inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
];

function estimateTokens(text: string) {
  return Math.max(1, Math.ceil(text.length / 4));
}

function resolveModelRates(provider: ProviderSnapshot) {
  if (provider.inputCostPer1M !== null && provider.outputCostPer1M !== null) {
    return {
      inputCostPer1M: provider.inputCostPer1M,
      outputCostPer1M: provider.outputCostPer1M,
    };
  }
  const matched = ANTHROPIC_RATE_LOOKUP.find((entry) => entry.match.test(provider.model));
  return matched ?? { inputCostPer1M: 0, outputCostPer1M: 0 };
}

function calculateCost({
  provider,
  promptTokens,
  completionTokens,
}: {
  provider: ProviderSnapshot;
  promptTokens: number;
  completionTokens: number;
}) {
  const rates = resolveModelRates(provider);
  return (
    (promptTokens / 1_000_000) * rates.inputCostPer1M +
    (completionTokens / 1_000_000) * rates.outputCostPer1M
  );
}

function extractCompletionText(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const content = "content" in payload ? payload.content : undefined;
  if (!Array.isArray(content) || content.length === 0) return "";
  const first = content[0];
  if (first && typeof first === "object" && "text" in first && typeof first.text === "string") {
    return first.text.trim();
  }
  return "";
}

function extractUsage(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("usage" in payload)) {
    return { promptTokens: null, completionTokens: null };
  }
  const usage = payload.usage;
  if (!usage || typeof usage !== "object") {
    return { promptTokens: null, completionTokens: null };
  }
  return {
    promptTokens:
      "input_tokens" in usage && typeof usage.input_tokens === "number"
        ? usage.input_tokens
        : null,
    completionTokens:
      "output_tokens" in usage && typeof usage.output_tokens === "number"
        ? usage.output_tokens
        : null,
  };
}

// Rate limit guard: wait between calls to stay under 50K input tokens/minute
const ANTHROPIC_MIN_DELAY_MS = 2000; // 2 seconds between calls
let lastAnthropicCallTime = 0;

async function rateLimitDelay() {
  const now = Date.now();
  const elapsed = now - lastAnthropicCallTime;
  if (elapsed < ANTHROPIC_MIN_DELAY_MS) {
    await new Promise((resolve) => setTimeout(resolve, ANTHROPIC_MIN_DELAY_MS - elapsed));
  }
  lastAnthropicCallTime = Date.now();
}

export async function invokeAnthropic({
  provider,
  apiKey,
  prompt,
}: {
  provider: ProviderSnapshot;
  apiKey: string;
  prompt: string;
}): Promise<InvocationResult> {
  const normalizedBaseUrl = provider.baseUrl.replace(/\/+$/, "");
  const MAX_RETRIES = 3;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    await rateLimitDelay();

    const response = await fetch(`${normalizedBaseUrl}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 1024,
        temperature: 0,
        messages: [{ role: "user", content: prompt }],
      }),
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as unknown;

    // Retry on rate limit (429) with exponential backoff
    if (response.status === 429 && attempt < MAX_RETRIES) {
      const backoff = Math.pow(2, attempt + 1) * 5000; // 10s, 20s, 40s
      console.log(`Rate limited (attempt ${attempt + 1}/${MAX_RETRIES}), waiting ${backoff / 1000}s...`);
      await new Promise((resolve) => setTimeout(resolve, backoff));
      continue;
    }

    if (!response.ok) {
      const errorMessage =
        payload &&
        typeof payload === "object" &&
        "error" in payload &&
        payload.error &&
        typeof payload.error === "object" &&
        "message" in payload.error &&
        typeof payload.error.message === "string"
          ? payload.error.message
          : `Anthropic request failed with status ${response.status}.`;
      throw new Error(errorMessage);
    }

    const outputText = extractCompletionText(payload);
    const usage = extractUsage(payload);
    const promptTokens = usage.promptTokens ?? estimateTokens(prompt);
    const completionTokens = usage.completionTokens ?? estimateTokens(outputText);

    return {
      outputText,
      promptTokens,
      completionTokens,
      estimatedCostUsd: calculateCost({ provider, promptTokens, completionTokens }),
    };
  }

  // Should never reach here, but just in case
  throw new Error("Exhausted all retries for Anthropic API call.");
}

function parseJudgeJson(text: string) {
  // Strip markdown code fences if present (```json ... ``` or ``` ... ```)
  let cleaned = text.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?\s*```$/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned) as { score?: unknown; reasoning?: unknown };
  } catch {
    // Fallback: extract first JSON object from the text
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]) as { score?: unknown; reasoning?: unknown };
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function judgeWithRubricAnthropic({
  provider,
  apiKey,
  rubricPrompt,
  inputText,
  expectedOutput,
  candidateOutput,
}: {
  provider: ProviderSnapshot;
  apiKey: string;
  rubricPrompt: string;
  inputText: string;
  expectedOutput?: string | null;
  candidateOutput: string;
}): Promise<RubricJudgeResult> {
  const prompt = [
    "You are scoring the quality of a candidate output for a local experiment runner.",
    'Return valid JSON with this exact shape: {"score": number, "reasoning": string}',
    "The score must be a number between 0 and 1.",
    "",
    "Rubric:",
    rubricPrompt.trim(),
    "",
    "Test case input:",
    inputText,
    "",
    expectedOutput?.trim() ? `Reference output:\n${expectedOutput.trim()}\n` : "",
    "Candidate output:",
    candidateOutput,
  ]
    .filter(Boolean)
    .join("\n");

  const invocation = await invokeAnthropic({ provider, apiKey, prompt });
  const parsed = parseJudgeJson(invocation.outputText);
  const score =
    parsed && typeof parsed.score === "number" && parsed.score >= 0 && parsed.score <= 1
      ? parsed.score
      : null;
  const reasoning =
    parsed && typeof parsed.reasoning === "string"
      ? parsed.reasoning.trim()
      : invocation.outputText;

  return { ...invocation, score, reasoning };
}
