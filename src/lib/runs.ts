import { RunStatus } from "@prisma/client";

import { db } from "@/lib/db";
import { renderPromptTemplate } from "@/lib/prompt-template";
import {
  invokeOpenAiCompatible,
  judgeWithRubric,
} from "@/lib/providers/openai-compatible";
import {
  invokeAnthropic,
  judgeWithRubricAnthropic,
} from "@/lib/providers/anthropic";

function isAnthropicProvider(provider: ProviderSnapshot): boolean {
  return provider.baseUrl.includes("anthropic.com");
}
import {
  computeCompositeScore,
  computeExactMatchScore,
  didPass,
} from "@/lib/scoring";
import type { ProviderSnapshot, ScoreSnapshot } from "@/lib/types";

export async function executeExperimentRun(experimentId: string) {
  const experiment = await db.experiment.findUnique({
    where: { id: experimentId },
    include: {
      dataset: {
        include: {
          testCases: {
            orderBy: { position: "asc" },
          },
        },
      },
      providerConfig: true,
      scoreConfig: true,
      candidates: {
        orderBy: [{ isBaseline: "desc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!experiment) {
    throw new Error("Experiment not found.");
  }

  if (!experiment.dataset || experiment.dataset.testCases.length === 0) {
    throw new Error("Import a dataset before running the experiment.");
  }

  if (!experiment.scoreConfig) {
    throw new Error("Configure scoring before running the experiment.");
  }

  if (experiment.candidates.length === 0) {
    throw new Error("Create at least one candidate before running the experiment.");
  }

  const providerSnapshot: ProviderSnapshot = {
    name: experiment.providerConfig.name,
    baseUrl: experiment.providerConfig.baseUrl,
    model: experiment.providerConfig.model,
    apiKeyEnvVar: experiment.providerConfig.apiKeyEnvVar,
    inputCostPer1M: experiment.providerConfig.inputCostPer1M,
    outputCostPer1M: experiment.providerConfig.outputCostPer1M,
  };

  const scoreSnapshot: ScoreSnapshot = {
    mode: experiment.scoreConfig.mode,
    rubricPrompt: experiment.scoreConfig.rubricPrompt,
    exactWeight: experiment.scoreConfig.exactWeight,
    rubricWeight: experiment.scoreConfig.rubricWeight,
    passThreshold: experiment.scoreConfig.passThreshold,
  };

  // Validate every case before starting any billable calls. Stored rows may
  // predate the importer that strips evaluation-only columns.
  const inputs = experiment.dataset.testCases.map((testCase) => ({
    testCase,
    variables: {
      ...(testCase.variablesJson ? JSON.parse(testCase.variablesJson) : {}),
      input: testCase.inputText,
    } as Record<string, string>,
  }));
  for (const candidate of experiment.candidates) {
    for (const { variables } of inputs) renderPromptTemplate(candidate.promptText, variables);
  }

  const apiKey = process.env[providerSnapshot.apiKeyEnvVar];

  if (!apiKey) {
    throw new Error(
      `Environment variable ${providerSnapshot.apiKeyEnvVar} is missing. Add it to .env before running this experiment.`,
    );
  }

  const run = await db.run.create({
    data: {
      experimentId: experiment.id,
      providerConfigId: experiment.providerConfigId,
      status: RunStatus.RUNNING,
      scoreMode: experiment.scoreConfig.mode,
      scoreSnapshotJson: JSON.stringify({ ...scoreSnapshot, isolatedPrompts: true }),
      providerSnapshotJson: JSON.stringify(providerSnapshot),
      totalCandidates: experiment.candidates.length,
      totalCases: experiment.dataset.testCases.length,
    },
  });

  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalCostUsd = 0;
  let errorCount = 0;

  try {
    for (const candidate of experiment.candidates) {
      for (const { testCase, variables } of inputs) {
        const prompt = renderPromptTemplate(candidate.promptText, variables);

        let outputText: string | null = null;
        let errorText: string | null = null;
        let exactMatchScore: number | null = null;
        let rubricScore: number | null = null;
        let judgeExplanation: string | null = null;
        let promptTokens = 0;
        let completionTokens = 0;
        let estimatedCostUsd = 0;

        try {
          const generation = isAnthropicProvider(providerSnapshot)
            ? await invokeAnthropic({
                provider: providerSnapshot,
                apiKey,
                prompt,
              })
            : await invokeOpenAiCompatible({
                provider: providerSnapshot,
                apiKey,
                prompt,
              });

          outputText = generation.outputText;
          promptTokens += generation.promptTokens;
          completionTokens += generation.completionTokens;
          estimatedCostUsd += generation.estimatedCostUsd;

          if (!outputText.trim()) throw new Error("The provider returned an empty response.");

          exactMatchScore = computeExactMatchScore(
            outputText,
            testCase.expectedOutput,
          );

          const rubricNeeded =
            scoreSnapshot.mode === "RUBRIC" ||
            (scoreSnapshot.mode === "COMPOSITE" &&
              (scoreSnapshot.rubricWeight ?? 0.5) > 0);

          if (rubricNeeded && scoreSnapshot.rubricPrompt) {
            const judgeResult = isAnthropicProvider(providerSnapshot)
              ? await judgeWithRubricAnthropic({
                  provider: providerSnapshot,
                  apiKey,
                  rubricPrompt: scoreSnapshot.rubricPrompt,
                  inputText: testCase.inputText,
                  expectedOutput: testCase.expectedOutput,
                  candidateOutput: outputText,
                })
              : await judgeWithRubric({
                  provider: providerSnapshot,
                  apiKey,
                  rubricPrompt: scoreSnapshot.rubricPrompt,
                  inputText: testCase.inputText,
                  expectedOutput: testCase.expectedOutput,
                  candidateOutput: outputText,
                });

            rubricScore = judgeResult.score;
            judgeExplanation = judgeResult.reasoning;
            promptTokens += judgeResult.promptTokens;
            completionTokens += judgeResult.completionTokens;
            estimatedCostUsd += judgeResult.estimatedCostUsd;
          }
        } catch (error) {
          errorText =
            (error instanceof Error && error.message) || "Unexpected provider failure.";
        }

        const compositeScore = errorText === null ? computeCompositeScore({
          mode: scoreSnapshot.mode,
          exactScore: exactMatchScore,
          rubricScore,
          exactWeight: scoreSnapshot.exactWeight,
          rubricWeight: scoreSnapshot.rubricWeight,
        }) : null;
        if (compositeScore === null) {
          errorText ??= "A required score is missing or outside the range 0 to 1.";
          errorCount += 1;
        }
        const passed = didPass(compositeScore, scoreSnapshot.passThreshold);

        totalPromptTokens += promptTokens;
        totalCompletionTokens += completionTokens;
        totalCostUsd += estimatedCostUsd;

        await db.runResult.create({
          data: {
            runId: run.id,
            candidateId: candidate.id,
            testCaseId: testCase.id,
            outputText,
            errorText,
            exactMatchScore,
            rubricScore,
            compositeScore,
            passed,
            judgeExplanation,
            estimatedInputTokens: promptTokens,
            estimatedOutputTokens: completionTokens,
            estimatedCostUsd,
          },
        });
      }
    }

    await db.run.update({
      where: { id: run.id },
      data: {
        status:
          errorCount > 0
            ? RunStatus.COMPLETED_WITH_ERRORS
            : RunStatus.COMPLETED,
        estimatedInputTokens: totalPromptTokens,
        estimatedOutputTokens: totalCompletionTokens,
        estimatedCostUsd: totalCostUsd,
        completedAt: new Date(),
      },
    });
  } catch (error) {
    await db.run.update({
      where: { id: run.id },
      data: {
        status: RunStatus.FAILED,
        completedAt: new Date(),
      },
    });

    throw error;
  }

  return run.id;
}
