import { promoteWinnerAction } from "@/app/actions/experiments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatNumber } from "@/lib/utils";
import type { LeaderboardEntry } from "@/lib/types";

type LeaderboardTableProps = {
  rows: LeaderboardEntry[];
  canPromote: boolean;
  experimentId: string;
  runId: string;
  winnerCandidateId: string | null;
};

export function LeaderboardTable({
  rows,
  canPromote,
  experimentId,
  runId,
  winnerCandidateId,
}: LeaderboardTableProps) {
  return (
    <div className="overflow-x-auto rounded-[28px] border border-white/10 bg-white/[0.03]">
      <table className="min-w-full divide-y divide-white/10 text-sm">
        <thead className="bg-black/20 text-left text-xs uppercase tracking-[0.22em] text-zinc-500">
          <tr>
            <th className="px-4 py-4">Candidate</th>
            <th className="px-4 py-4">Avg Score</th>
            <th className="px-4 py-4">Delta</th>
            <th className="px-4 py-4">Pass Rate</th>
            <th className="px-4 py-4">Errors</th>
            <th className="px-4 py-4">Exact</th>
            <th className="px-4 py-4">Rubric</th>
            <th className="px-4 py-4">Tokens</th>
            <th className="px-4 py-4">Cost</th>
            <th className="px-4 py-4 text-right">Winner</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((row, index) => (
            <tr key={row.candidateId} className={canPromote && index === 0 ? "bg-cyan-400/4" : ""}>
              <td className="px-4 py-4">
                <div className="flex items-center gap-3">
                  <div>
                    <p className="font-display text-sm font-medium text-white">
                      {row.candidateName}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      {row.isBaseline ? <Badge>Baseline</Badge> : null}
                      {winnerCandidateId === row.candidateId ? (
                        <Badge variant="success">Promoted</Badge>
                      ) : null}
                    </div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-4 text-white">{row.averageScore === null ? "Unscored" : formatNumber(row.averageScore, 3)}</td>
              <td className="px-4 py-4 text-zinc-300">
                {!canPromote || row.scoreDeltaFromBaseline === null ? "—" : row.isBaseline ? "Baseline" : `${row.scoreDeltaFromBaseline >= 0 ? "+" : ""}${formatNumber(row.scoreDeltaFromBaseline, 3)}`}
              </td>
              <td className="px-4 py-4 text-zinc-300">
                {row.passRate === null ? "N/A" : `${formatNumber(row.passRate * 100, 1)}%`}
              </td>
              <td className="px-4 py-4 text-zinc-300">{row.errorCount}</td>
              <td className="px-4 py-4 text-zinc-300">
                {row.exactAverage === null ? "N/A" : formatNumber(row.exactAverage, 3)}
              </td>
              <td className="px-4 py-4 text-zinc-300">
                {row.rubricAverage === null ? "N/A" : formatNumber(row.rubricAverage, 3)}
              </td>
              <td className="px-4 py-4 text-zinc-300">
                {formatNumber(row.totalPromptTokens + row.totalCompletionTokens, 0)}
              </td>
              <td className="px-4 py-4 text-zinc-300">
                {row.totalCostUsd > 0 ? formatCurrency(row.totalCostUsd) : "Unpriced"}
              </td>
              <td className="px-4 py-4 text-right">
                {!canPromote ? "Unavailable" : winnerCandidateId === row.candidateId ? (
                  <span className="text-sm text-emerald-200">Selected</span>
                ) : (
                  <form action={promoteWinnerAction}>
                    <input type="hidden" name="experimentId" value={experimentId} />
                    <input type="hidden" name="candidateId" value={row.candidateId} />
                    <input type="hidden" name="runId" value={runId} />
                    <Button size="sm" variant="secondary" type="submit">
                      Promote
                    </Button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
