import { db } from "@/lib/db";
import { legacyPromptAtRisk } from "@/lib/prompt-template";
import { getRunDetail } from "@/lib/queries";
import { computeCompositeScore } from "@/lib/scoring";
import type { ScoreSnapshot } from "@/lib/types";

type RunDetail = NonNullable<Awaited<ReturnType<typeof getRunDetail>>>;

// The results screen and the write path must agree, even for older saved runs.
export function promotionBlock(run: RunDetail): string | null {
  const { candidates, dataset } = run.experiment;
  const cases = dataset?.testCases ?? [];
  const scoring = JSON.parse(run.scoreSnapshotJson) as ScoreSnapshot & { isolatedPrompts?: boolean };
  if (run.status !== "COMPLETED") {
    return "Only a completed run with no errors can be promoted.";
  }
  if (!scoring.isolatedPrompts) {
    const hasAnswers = cases.some((row) => row.expectedOutput?.trim());
    if (candidates.some((c) => legacyPromptAtRisk(c.promptText, hasAnswers))) {
      return "This older run may have shown answers or labels to a candidate. Rerun before promotion.";
    }
  }

  const candidateIds = new Set(candidates.map((c) => c.id));
  const caseIds = new Set(cases.map((c) => c.id));
  if (!candidateIds.size || !caseIds.size ||
      candidateIds.size !== run.totalCandidates || caseIds.size !== run.totalCases ||
      run.results.length !== run.totalCandidates * run.totalCases) {
    return "The run is missing candidates or test results.";
  }
  // SQLite enforces one result per (run, candidate, case). With the count
  // above, membership checks therefore prove coverage of the full matrix.
  for (const row of run.results) {
    if (!candidateIds.has(row.candidateId) || !caseIds.has(row.testCaseId) ||
        row.errorText !== null || !row.outputText?.trim() || row.compositeScore === null ||
        row.compositeScore !== computeCompositeScore({
          mode: run.scoreMode, exactScore: row.exactMatchScore, rubricScore: row.rubricScore,
          exactWeight: scoring.exactWeight, rubricWeight: scoring.rubricWeight,
        })) {
      return "Every candidate needs a valid score on every case before promotion.";
    }
  }
  return null;
}

export async function promoteWinner(experimentId: string, runId: string, candidateId: string) {
  if (!experimentId || !runId || !candidateId) return false;
  const run = await getRunDetail(runId);
  if (!run || run.experimentId !== experimentId || promotionBlock(run) ||
      !run.experiment.candidates.some((candidate) => candidate.id === candidateId)) {
    return false;
  }
  await db.experiment.update({
    where: { id: experimentId },
    data: { winnerCandidateId: candidateId },
  });
  return true;
}
