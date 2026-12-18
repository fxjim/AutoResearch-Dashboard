import type { ScoreMode } from "@prisma/client";

export type ParsedDatasetCase = {
  label?: string;
  inputText: string;
  expectedOutput?: string;
  variables: Record<string, string>;
};

export type CandidateDraft = {
  name: string;
  promptText: string;
};

export type ProviderSnapshot = {
  name: string;
  baseUrl: string;
  model: string;
  apiKeyEnvVar: string;
  inputCostPer1M: number | null;
  outputCostPer1M: number | null;
};

export type ScoreSnapshot = {
  mode: ScoreMode;
  rubricPrompt: string | null;
  exactWeight: number | null;
  rubricWeight: number | null;
  passThreshold: number;
};

export type LeaderboardEntry = {
  candidateId: string;
  candidateName: string;
  isBaseline: boolean;
  averageScore: number | null;
  scoreDeltaFromBaseline: number | null;
  passRate: number | null;
  exactAverage: number | null;
  rubricAverage: number | null;
  errorCount: number;
  totalCostUsd: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  completedCases: number;
};
