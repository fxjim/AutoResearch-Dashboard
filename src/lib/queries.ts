import { db } from "@/lib/db";
import type { LeaderboardEntry } from "@/lib/types";

function average(values: Array<number | null | undefined>) {
  const filtered = values.filter((value): value is number => typeof value === "number");

  if (filtered.length === 0) {
    return null;
  }

  return filtered.reduce((sum, value) => sum + value, 0) / filtered.length;
}

export async function getExperimentsList() {
  return db.experiment.findMany({
    include: {
      dataset: true,
      scoreConfig: true,
      providerConfig: true,
      winnerCandidate: true,
      candidates: {
        orderBy: [{ isBaseline: "desc" }, { createdAt: "asc" }],
      },
      runs: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getProviderConfigs() {
  return db.providerConfig.findMany({
    orderBy: { updatedAt: "desc" },
  });
}

export async function getExperimentDetail(experimentId: string) {
  return db.experiment.findUnique({
    where: { id: experimentId },
    include: {
      dataset: {
        include: {
          testCases: {
            orderBy: { position: "asc" },
            take: 5,
          },
        },
      },
      scoreConfig: true,
      providerConfig: true,
      candidates: {
        orderBy: [{ isBaseline: "desc" }, { createdAt: "asc" }],
      },
      runs: {
        orderBy: { createdAt: "desc" },
        take: 5,
      },
      winnerCandidate: true,
    },
  });
}

export async function getRunDetail(runId: string) {
  return db.run.findUnique({
    where: { id: runId },
    include: {
      experiment: {
        include: {
          winnerCandidate: true,
          candidates: {
            orderBy: [{ isBaseline: "desc" }, { createdAt: "asc" }],
          },
          dataset: {
            include: {
              testCases: {
                orderBy: { position: "asc" },
              },
            },
          },
          scoreConfig: true,
        },
      },
      results: {
        include: {
          candidate: true,
          testCase: true,
        },
        orderBy: [{ candidate: { createdAt: "asc" } }, { testCase: { position: "asc" } }],
      },
    },
  });
}

export function buildLeaderboard(
  candidates: Array<{ id: string; name: string; isBaseline: boolean }>,
  results: Array<{
    candidateId: string;
    compositeScore: number;
    passed: boolean;
    errorText?: string | null;
    exactMatchScore: number | null;
    rubricScore: number | null;
    estimatedCostUsd: number;
    estimatedInputTokens: number;
    estimatedOutputTokens: number;
  }>,
): LeaderboardEntry[] {
  const rows = candidates
    .map((candidate) => {
      const candidateResults = results.filter(
        (result) => result.candidateId === candidate.id,
      );
      const completedCases = candidateResults.length;

      return {
        candidateId: candidate.id,
        candidateName: candidate.name,
        isBaseline: candidate.isBaseline,
        averageScore:
          completedCases === 0
            ? 0
            : candidateResults.reduce(
                (sum, result) => sum + result.compositeScore,
                0,
              ) / completedCases,
        scoreDeltaFromBaseline: 0,
        passRate:
          completedCases === 0
            ? 0
            : candidateResults.filter((result) => result.passed).length / completedCases,
        exactAverage: average(candidateResults.map((result) => result.exactMatchScore)),
        rubricAverage: average(candidateResults.map((result) => result.rubricScore)),
        errorCount: candidateResults.filter((result) => Boolean(result.errorText)).length,
        totalCostUsd: candidateResults.reduce(
          (sum, result) => sum + result.estimatedCostUsd,
          0,
        ),
        totalPromptTokens: candidateResults.reduce(
          (sum, result) => sum + result.estimatedInputTokens,
          0,
        ),
        totalCompletionTokens: candidateResults.reduce(
          (sum, result) => sum + result.estimatedOutputTokens,
          0,
        ),
        completedCases,
      } satisfies LeaderboardEntry;
    })
    .sort((left, right) => {
      if (right.averageScore !== left.averageScore) {
        return right.averageScore - left.averageScore;
      }

      if (left.errorCount !== right.errorCount) {
        return left.errorCount - right.errorCount;
      }

      return right.passRate - left.passRate;
    });

  const baselineAverage =
    rows.find((row) => row.isBaseline)?.averageScore ?? rows[0]?.averageScore ?? 0;

  return rows.map((row) => ({
    ...row,
    scoreDeltaFromBaseline: row.averageScore - baselineAverage,
  }));
}
