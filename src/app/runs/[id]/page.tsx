import { notFound } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { LeaderboardTable } from "@/components/results/leaderboard-table";
import { ResultsWorkbench } from "@/components/results/results-workbench";
import { Badge } from "@/components/ui/badge";
import { promotionBlock } from "@/lib/promotion";
import { buildLeaderboard, getRunDetail } from "@/lib/queries";
import {
  formatCurrency,
  formatEnumLabel,
  formatNumber,
} from "@/lib/utils";

export default async function RunResultsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const run = await getRunDetail(id);

  if (!run || !run.experiment.dataset) {
    notFound();
  }

  const block = promotionBlock(run);
  const leaderboard = buildLeaderboard(run.experiment.candidates, run.results);
  const winningRow = block ? null : leaderboard[0];
  const scored = run.results.filter((r) => r.errorText === null && r.compositeScore !== null);
  const runErrorCount = run.results.length - scored.length;
  const passCount = scored.filter((result) => result.passed).length;
  const providerSnapshot = JSON.parse(run.providerSnapshotJson) as {
    model?: string;
    baseUrl?: string;
    apiKeyEnvVar?: string;
  };
  const scoreSnapshot = JSON.parse(run.scoreSnapshotJson) as {
    passThreshold?: number;
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="panel flex flex-col gap-5 p-6 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{formatEnumLabel(run.status)}</Badge>
              <Badge>{formatEnumLabel(run.scoreMode)}</Badge>
              {!block && run.experiment.winnerCandidate ? (
                <Badge variant="success">
                  Winner: {run.experiment.winnerCandidate.name}
                </Badge>
              ) : null}
            </div>
            <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white">
              {run.experiment.name} results
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-zinc-400">
              Compare outputs, inspect prompt diffs, review per-test performance, and promote the best candidate.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Best Candidate</p>
              <p className="mt-2 text-lg text-white">
                {winningRow?.candidateName ?? "N/A"}
              </p>
              <p className="mt-2 text-sm text-zinc-500">
                {winningRow?.averageScore != null ? `Avg ${formatNumber(winningRow.averageScore, 3)}` : "No winner"}
              </p>
            </div>
            <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Run Health</p>
              <p className="mt-2 text-lg text-white">
                {runErrorCount > 0 ? `${runErrorCount} errors` : run.status !== "COMPLETED" ? "Incomplete" : block ? "Review required" : "Clean"}
              </p>
              <p className="mt-2 text-sm text-zinc-500">
                {formatNumber(passCount, 0)} passes across {formatNumber(scored.length, 0)} scored results
              </p>
            </div>
            <div className="rounded-[24px] border border-white/10 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Total Cost</p>
              <p className="mt-2 text-lg text-white">
                {run.estimatedCostUsd > 0 ? formatCurrency(run.estimatedCostUsd) : "Unpriced"}
              </p>
              <p className="mt-2 text-sm text-zinc-500">
                {formatNumber(run.estimatedInputTokens + run.estimatedOutputTokens, 0)} tokens
              </p>
            </div>
          </div>
        </section>

        <section className="grid gap-5 xl:grid-cols-4">
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Provider Model</p>
            <p className="mt-2 text-base text-white">{providerSnapshot.model ?? "Unknown"}</p>
            <p className="mt-2 text-sm text-zinc-500">{providerSnapshot.baseUrl ?? ""}</p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">API Key Env</p>
            <p className="mt-2 text-base text-white">
              {providerSnapshot.apiKeyEnvVar ?? "Unknown"}
            </p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Pass Threshold</p>
            <p className="mt-2 text-base text-white">
              {formatNumber((scoreSnapshot.passThreshold ?? 0) * 100, 0)}%
            </p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Matrix Size</p>
            <p className="mt-2 text-base text-white">
              {run.totalCandidates} candidates x {run.totalCases} cases
            </p>
          </div>
        </section>

        <section className="space-y-5">
          <div>
            <h2 className="panel-title">Leaderboard</h2>
            {block ? (
              <p className="mt-2 text-sm text-amber-200" role="status">
                {block} Scores are shown for review only. Errors are unscored.
              </p>
            ) : (
              <p className="mt-2 text-sm text-zinc-400">
                Compare each average with the baseline before choosing a winner.
              </p>
            )}
          </div>
          <LeaderboardTable
            rows={leaderboard}
            experimentId={run.experimentId}
            runId={run.id}
            canPromote={!block}
            winnerCandidateId={block ? null : run.experiment.winnerCandidateId}
          />
        </section>

        <ResultsWorkbench
          candidates={run.experiment.candidates.map((candidate) => ({
            id: candidate.id,
            name: candidate.name,
            promptText: candidate.promptText,
            isBaseline: candidate.isBaseline,
          }))}
          testCases={run.experiment.dataset.testCases.map((testCase) => ({
            id: testCase.id,
            label: testCase.label,
            inputText: testCase.inputText,
            expectedOutput: testCase.expectedOutput,
            position: testCase.position,
          }))}
          results={run.results.map((result) => ({
            candidateId: result.candidateId,
            testCaseId: result.testCaseId,
            outputText: result.outputText,
            errorText: result.errorText,
            compositeScore: result.errorText === null ? result.compositeScore : null,
            exactMatchScore: result.exactMatchScore,
            rubricScore: result.rubricScore,
            judgeExplanation: result.judgeExplanation,
            estimatedCostUsd: result.estimatedCostUsd,
          }))}
          leaderboard={leaderboard}
        />
      </div>
    </AppShell>
  );
}
