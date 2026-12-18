"use server";

import { DatasetFormat, ScoreMode } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { parseDatasetInput, validateDatasetForScoreMode } from "@/lib/datasets";
import { renderPromptTemplate } from "@/lib/prompt-template";
import { promoteWinner } from "@/lib/promotion";
import { db } from "@/lib/db";
import { executeExperimentRun } from "@/lib/runs";

export type ActionState = {
  error?: string;
};

const initialActionState: ActionState = {};

const candidateDraftSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1),
      promptText: z.string().trim().min(1),
    }),
  )
  .min(1, "Add at least one candidate variant.");

function optionalString(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function optionalNumber(value: FormDataEntryValue | null) {
  const normalized = optionalString(value);

  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

async function readDatasetText(formData: FormData) {
  const pastedText = optionalString(formData.get("datasetText"));
  const uploadedFile = formData.get("datasetFile");

  if (uploadedFile instanceof File && uploadedFile.size > 0) {
    return {
      text: await uploadedFile.text(),
      fileName: uploadedFile.name,
    };
  }

  return {
    text: pastedText,
    fileName: null,
  };
}

function detectDatasetFormat(fileName: string | null, requestedFormat: "json" | "csv") {
  if (!fileName) {
    return requestedFormat;
  }

  if (fileName.endsWith(".csv")) {
    return "csv" as const;
  }

  if (fileName.endsWith(".json")) {
    return "json" as const;
  }

  return requestedFormat;
}

function normalizeApiEnvVar(value: string) {
  const normalized = value
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .toUpperCase();

  if (!normalized) {
    return "OPENAI_API_KEY";
  }

  return /^[A-Z_]/.test(normalized) ? normalized : `_${normalized}`;
}

export async function createExperimentAction(
  _previousState: ActionState = initialActionState,
  formData: FormData,
): Promise<ActionState> {
  void _previousState;

  let redirectPath: string | null = null;

  try {
    const name = optionalString(formData.get("name"));
    const description = optionalString(formData.get("description")) || null;
    const notes = optionalString(formData.get("notes")) || null;
    const basePrompt = optionalString(formData.get("basePrompt"));
    const datasetName =
      optionalString(formData.get("datasetName")) || "Imported Dataset";
    const requestedDatasetFormat =
      optionalString(formData.get("datasetFormat")) === "csv" ? "csv" : "json";
    const providerMode =
      optionalString(formData.get("providerMode")) === "existing"
        ? "existing"
        : "new";
    const existingProviderId = optionalString(formData.get("existingProviderId"));
    const scoreModeRaw = optionalString(formData.get("scoreMode"));
    const rubricPrompt = optionalString(formData.get("rubricPrompt")) || null;
    const passThreshold = optionalNumber(formData.get("passThreshold"));
    const exactWeight = optionalNumber(formData.get("exactWeight"));
    const rubricWeight = optionalNumber(formData.get("rubricWeight"));
    const candidateDrafts = candidateDraftSchema.parse(
      JSON.parse(optionalString(formData.get("candidatesJson")) || "[]"),
    );

    if (name.length < 2) {
      throw new Error("Give the experiment a name.");
    }

    if (basePrompt.length < 10) {
      throw new Error("Add a clear baseline prompt before creating the experiment.");
    }

    const scoreMode = z.nativeEnum(ScoreMode).parse(scoreModeRaw);

    if (passThreshold === null || !Number.isFinite(passThreshold)) {
      throw new Error("Set a pass threshold between 0 and 1.");
    }

    if (passThreshold < 0 || passThreshold > 1) {
      throw new Error("Pass threshold must be between 0 and 1.");
    }

    if (scoreMode === ScoreMode.RUBRIC && !rubricPrompt) {
      throw new Error("Rubric scoring needs a rubric prompt.");
    }

    if (scoreMode === ScoreMode.COMPOSITE) {
      const exact = exactWeight ?? 0.5;
      const rubric = rubricWeight ?? 0.5;
      if (exactWeight === null && rubricWeight === null) {
        throw new Error("Set at least one composite score weight.");
      }
      if (!Number.isFinite(exact + rubric) || exact < 0 || rubric < 0 || exact + rubric === 0) {
        throw new Error("Choose nonnegative weights with at least one positive weight.");
      }
      if (rubric > 0 && !rubricPrompt) {
        throw new Error("Composite scoring needs a rubric prompt when rubric weight is above zero.");
      }
    }

    const datasetSource = await readDatasetText(formData);
    const requestedDatasetFormatWithFileHint = detectDatasetFormat(
      datasetSource.fileName,
      requestedDatasetFormat,
    );
    const { parsedCases, resolvedFormat } = parseDatasetInput({
      text: datasetSource.text,
      format: requestedDatasetFormatWithFileHint,
    });

    const normalizedCandidateDrafts = candidateDrafts.map((candidate) => ({
      name: candidate.name.trim(),
      promptText: candidate.promptText.trim(),
    }));
    const candidateNames = normalizedCandidateDrafts.map((candidate) =>
      candidate.name.toLowerCase(),
    );
    const duplicateName = candidateNames.find(
      (candidateName, index) => candidateNames.indexOf(candidateName) !== index,
    );

    if (duplicateName) {
      throw new Error("Candidate names must be unique.");
    }

    if (
      normalizedCandidateDrafts.some(
        (candidate) => candidate.promptText.trim() === basePrompt.trim(),
      )
    ) {
      throw new Error("At least one candidate prompt must differ from the baseline prompt.");
    }

    const candidatePromptTexts = normalizedCandidateDrafts.map((candidate) =>
      candidate.promptText.replace(/\s+/g, " ").trim(),
    );
    const duplicatePrompt = candidatePromptTexts.find(
      (promptText, index) => candidatePromptTexts.indexOf(promptText) !== index,
    );

    if (duplicatePrompt) {
      throw new Error("Candidate prompts must be meaningfully distinct.");
    }

    validateDatasetForScoreMode(parsedCases, {
      mode: scoreMode,
      exactWeight,
      rubricWeight,
    });

    for (const prompt of [basePrompt, ...candidateDrafts.map((draft) => draft.promptText)]) {
      for (const row of parsedCases) renderPromptTemplate(prompt, row.variables);
    }

    let providerConfigId = existingProviderId;

    if (providerMode === "existing") {
      if (!existingProviderId) {
        throw new Error("Select an existing provider config or create a new one.");
      }

      const providerExists = await db.providerConfig.findUnique({
        where: { id: existingProviderId },
        select: { id: true },
      });

      if (!providerExists) {
        throw new Error("Selected provider config was not found.");
      }
    } else {
      const providerName = optionalString(formData.get("providerName"));
      const providerBaseUrl = optionalString(formData.get("providerBaseUrl"));
      const providerModel = optionalString(formData.get("providerModel"));
      const providerApiKeyEnvVar = normalizeApiEnvVar(
        optionalString(formData.get("providerApiKeyEnvVar")) || "OPENAI_API_KEY",
      );
      const inputCostPer1M = optionalNumber(formData.get("providerInputCostPer1M"));
      const outputCostPer1M = optionalNumber(
        formData.get("providerOutputCostPer1M"),
      );

      if (!providerName || !providerBaseUrl || !providerModel) {
        throw new Error("Fill in the provider name, base URL, and model.");
      }

      try {
        new URL(providerBaseUrl);
      } catch {
        throw new Error("Provider base URL must be a valid URL.");
      }

      if (
        inputCostPer1M !== null &&
        (Number.isNaN(inputCostPer1M) || inputCostPer1M < 0)
      ) {
        throw new Error("Input token pricing must be a positive number.");
      }

      if (
        outputCostPer1M !== null &&
        (Number.isNaN(outputCostPer1M) || outputCostPer1M < 0)
      ) {
        throw new Error("Output token pricing must be a positive number.");
      }

      const provider = await db.providerConfig.create({
        data: {
          name: providerName,
          baseUrl: providerBaseUrl,
          model: providerModel,
          apiKeyEnvVar: providerApiKeyEnvVar,
          inputCostPer1M:
            inputCostPer1M === null || Number.isNaN(inputCostPer1M)
              ? null
              : inputCostPer1M,
          outputCostPer1M:
            outputCostPer1M === null || Number.isNaN(outputCostPer1M)
              ? null
              : outputCostPer1M,
        },
      });

      providerConfigId = provider.id;
    }

    if (!providerConfigId) {
      throw new Error("Provider configuration could not be resolved.");
    }

    const experiment = await db.$transaction(async (tx) => {
      const createdExperiment = await tx.experiment.create({
        data: {
          name,
          description,
          notes,
          providerConfigId,
        },
      });

      const dataset = await tx.dataset.create({
        data: {
          experimentId: createdExperiment.id,
          name: datasetName,
          format: resolvedFormat === "csv" ? DatasetFormat.CSV : DatasetFormat.JSON,
          sourceText: datasetSource.text.trim(),
          rowCount: parsedCases.length,
        },
      });

      await tx.testCase.createMany({
        data: parsedCases.map((testCase, index) => ({
          datasetId: dataset.id,
          position: index,
          label: testCase.label,
          inputText: testCase.inputText,
          expectedOutput: testCase.expectedOutput,
          variablesJson: JSON.stringify(testCase.variables),
        })),
      });

      await tx.scoreConfig.create({
        data: {
          experimentId: createdExperiment.id,
          mode: scoreMode,
          rubricPrompt,
          exactWeight:
            scoreMode === ScoreMode.EXACT_MATCH || scoreMode === ScoreMode.COMPOSITE
              ? exactWeight
              : null,
          rubricWeight:
            scoreMode === ScoreMode.RUBRIC || scoreMode === ScoreMode.COMPOSITE
              ? rubricWeight
              : null,
          passThreshold,
        },
      });

      await tx.candidate.createMany({
        data: [
          {
            experimentId: createdExperiment.id,
            name: "Baseline",
            promptText: basePrompt,
            isBaseline: true,
          },
          ...normalizedCandidateDrafts.map((candidate) => ({
            experimentId: createdExperiment.id,
            name: candidate.name,
            promptText: candidate.promptText,
            isBaseline: false,
          })),
        ],
      });

      return createdExperiment;
    });

    revalidatePath("/experiments");
    redirectPath = `/experiments/${experiment.id}`;
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not create experiment.",
    };
  }

  if (redirectPath) {
    redirect(redirectPath);
  }

  return {};
}

export async function runExperimentAction(
  _previousState: ActionState = initialActionState,
  formData: FormData,
): Promise<ActionState> {
  void _previousState;

  let redirectPath: string | null = null;

  try {
    const experimentId = optionalString(formData.get("experimentId"));

    if (!experimentId) {
      throw new Error("Experiment id is missing.");
    }

    const runId = await executeExperimentRun(experimentId);

    revalidatePath(`/experiments/${experimentId}`);
    revalidatePath("/experiments");
    redirectPath = `/runs/${runId}`;
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not run experiment.",
    };
  }

  if (redirectPath) {
    redirect(redirectPath);
  }

  return {};
}

export async function promoteWinnerAction(formData: FormData) {
  const experimentId = optionalString(formData.get("experimentId"));
  const candidateId = optionalString(formData.get("candidateId"));
  const runId = optionalString(formData.get("runId"));

  if (!(await promoteWinner(experimentId, runId, candidateId))) return;

  revalidatePath("/experiments");
  revalidatePath(`/experiments/${experimentId}`);
  revalidatePath(`/runs/${runId}`);
}
