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

const MODEL_RATE_LOOKUP: Array<{
  match: RegExp;
  inputCostPer1M: number;
  outputCostPer1M: number;
}> = [
  { match: /gpt-4o-mini/i, inputCostPer1M: 0.15, outputCostPer1M: 0.6 },
  { match: /gpt-4o/i, inputCostPer1M: 2.5, outputCostPer1M: 10 },
  { match: /gpt-4\.1-mini/i, inputCostPer1M: 0.4, outputCostPer1M: 1.6 },
  { match: /gpt-4\.1/i, inputCostPer1M: 2, outputCostPer1M: 8 },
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

  const matched = MODEL_RATE_LOOKUP.find((entry) => entry.match.test(provider.model));

  if (!matched) {
    return {
      inputCostPer1M: 0,
      outputCostPer1M: 0,
    };
  }

  return matched;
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
  if (!payload || typeof payload !== "object") {
    return "";
  }

  const choices = "choices" in payload ? payload.choices : undefined;

  if (!Array.isArray(choices) || choices.length === 0) {
    return "";
  }

  const firstChoice = choices[0];

  if (!firstChoice || typeof firstChoice !== "object" || !("message" in firstChoice)) {
    return "";
  }

  const message = firstChoice.message;

  if (!message || typeof message !== "object" || !("content" in message)) {
    return "";
  }

  const content = message.content;

  if (typeof content === "string") {
    return content.trim();
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }

        if (
          part &&
          typeof part === "object" &&
          "text" in part &&
          typeof part.text === "string"
        ) {
          return part.text;
        }

        return "";
      })
      .join("\n")
      .trim();
  }

  return "";
}

function extractUsage(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("usage" in payload)) {
    return {
      promptTokens: null,
      completionTokens: null,
    };
  }

  const usage = payload.usage;

  if (!usage || typeof usage !== "object") {
    return {
      promptTokens: null,
      completionTokens: null,
    };
  }

  return {
    promptTokens:
      "prompt_tokens" in usage && typeof usage.prompt_tokens === "number"
        ? usage.prompt_tokens
        : null,
    completionTokens:
      "completion_tokens" in usage && typeof usage.completion_tokens === "number"
        ? usage.completion_tokens
        : null,
  };
}

export async function invokeOpenAiCompatible({
  provider,
  apiKey,
  prompt,
}: {
  provider: ProviderSnapshot;
  apiKey: string;
  prompt: string;
}): Promise<InvocationResult> {
  const normalizedBaseUrl = provider.baseUrl.replace(/\/+$/, "");
  const response = await fetch(`${normalizedBaseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: provider.model,
      temperature: 0,
      messages: [{ role: "user", content: prompt }],
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as unknown;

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
        : `Provider request failed with status ${response.status}.`;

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
    estimatedCostUsd: calculateCost({
      provider,
      promptTokens,
      completionTokens,
    }),
  };
}

function parseJudgeJson(text: string) {
  const direct = text.trim();

  try {
    return JSON.parse(direct) as { score?: unknown; reasoning?: unknown };
  } catch {
    const jsonMatch = direct.match(/\{[\s\S]*\}/);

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

export async function judgeWithRubric({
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
    "Return valid JSON with this exact shape: {\"score\": number, \"reasoning\": string}",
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

  const invocation = await invokeOpenAiCompatible({
    provider,
    apiKey,
    prompt,
  });

  const parsed = parseJudgeJson(invocation.outputText);
  const score =
    parsed && typeof parsed.score === "number" && parsed.score >= 0 && parsed.score <= 1
      ? parsed.score
      : null;
  const reasoning =
    parsed && typeof parsed.reasoning === "string"
      ? parsed.reasoning.trim()
      : invocation.outputText;

  return {
    ...invocation,
    score,
    reasoning,
  };
}

