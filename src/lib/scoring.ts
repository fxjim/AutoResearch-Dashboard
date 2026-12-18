import { ScoreMode } from "@prisma/client";

export function normalizeTextForExactMatch(text: string) {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function computeExactMatchScore(
  outputText: string | null | undefined,
  expectedOutput: string | null | undefined,
) {
  if (!outputText || !expectedOutput) {
    return null;
  }

  return normalizeTextForExactMatch(outputText) ===
    normalizeTextForExactMatch(expectedOutput)
    ? 1
    : 0;
}

export function computeCompositeScore({
  mode,
  exactScore,
  rubricScore,
  exactWeight,
  rubricWeight,
}: {
  mode: ScoreMode;
  exactScore: number | null;
  rubricScore: number | null;
  exactWeight: number | null;
  rubricWeight: number | null;
}) {
  if (mode === ScoreMode.EXACT_MATCH) {
    return exactScore;
  }

  if (mode === ScoreMode.RUBRIC) {
    return rubricScore;
  }

  const exact = exactScore ?? 0;
  const rubric = rubricScore ?? 0;
  const normalizedExactWeight = Math.max(exactWeight ?? 0.5, 0);
  const normalizedRubricWeight = Math.max(rubricWeight ?? 0.5, 0);
  const totalWeight = normalizedExactWeight + normalizedRubricWeight;

  if (!Number.isFinite(totalWeight) || totalWeight === 0 ||
      (normalizedExactWeight > 0 && exactScore === null) ||
      (normalizedRubricWeight > 0 && rubricScore === null)) {
    return null;
  }

  return (
    (exact * normalizedExactWeight + rubric * normalizedRubricWeight) / totalWeight
  );
}

export function didPass(score: number | null, passThreshold: number) {
  return score !== null && score >= passThreshold;
}

