"use client";

import { useMemo, useState } from "react";
import { diffWords } from "diff";
import { ArrowRightLeft, FileDiff, ListFilter } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { formatCurrency, formatNumber, truncateText } from "@/lib/utils";

type CandidateOption = {
  id: string;
  name: string;
  promptText: string;
  isBaseline: boolean;
};

type TestCaseOption = {
  id: string;
  label: string | null;
  inputText: string;
  expectedOutput: string | null;
  position: number;
};

type ResultOption = {
  candidateId: string;
  testCaseId: string;
  outputText: string | null;
  errorText: string | null;
  compositeScore: number;
  passed: boolean;
  exactMatchScore: number | null;
  rubricScore: number | null;
  judgeExplanation: string | null;
  estimatedCostUsd: number;
};

type ResultsWorkbenchProps = {
  candidates: CandidateOption[];
  testCases: TestCaseOption[];
  results: ResultOption[];
  leaderboardCandidateIds: string[];
};

function DiffBlock({
  before,
  after,
}: {
  before: string;
  after: string;
}) {
  const segments = diffWords(before, after);

  return (
    <div className="rounded-[24px] border border-white/10 bg-black/20 p-4 text-sm leading-7 text-zinc-200">
      {segments.map((segment, index) => (
        <span
          key={`${segment.value}-${index}`}
          className={
            segment.added
              ? "rounded bg-emerald-400/20 px-1 text-emerald-100"
              : segment.removed
                ? "rounded bg-rose-400/15 px-1 text-rose-100 line-through"
                : ""
          }
        >
          {segment.value}
        </span>
      ))}
    </div>
  );
}

function CandidateAggregate({
  candidate,
  results,
}: {
  candidate: CandidateOption | undefined;
  results: ResultOption[];
}) {
  if (!candidate) {
    return null;
  }

  const candidateResults = results.filter((result) => result.candidateId === candidate.id);
  const total = candidateResults.length;
  const avgScore =
    total === 0
      ? 0
      : candidateResults.reduce((sum, result) => sum + result.compositeScore, 0) / total;
  const passRate =
    total === 0
      ? 0
      : candidateResults.filter((result) => result.passed).length / total;
  const errorCount = candidateResults.filter((result) => Boolean(result.errorText)).length;

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
        <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Average</p>
        <p className="mt-2 text-white">{formatNumber(avgScore, 3)}</p>
      </div>
      <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
        <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Pass rate</p>
        <p className="mt-2 text-white">{formatNumber(passRate * 100, 1)}%</p>
      </div>
      <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
        <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Errors</p>
        <p className="mt-2 text-white">{errorCount}</p>
      </div>
    </div>
  );
}

export function ResultsWorkbench({
  candidates,
  testCases,
  results,
  leaderboardCandidateIds,
}: ResultsWorkbenchProps) {
  const baseline = candidates.find((candidate) => candidate.isBaseline) ?? candidates[0];
  const [candidateAId, setCandidateAId] = useState(
    leaderboardCandidateIds[0] ?? candidates[0]?.id ?? "",
  );
  const [candidateBId, setCandidateBId] = useState(
    leaderboardCandidateIds.find((candidateId) => candidateId !== candidateAId) ??
      baseline?.id ??
      candidates[1]?.id ??
      candidates[0]?.id ??
      "",
  );
  const [selectedTestCaseId, setSelectedTestCaseId] = useState(testCases[0]?.id ?? "");

  const candidateA =
    candidates.find((candidate) => candidate.id === candidateAId) ?? candidates[0];
  const candidateB =
    candidates.find((candidate) => candidate.id === candidateBId) ?? candidates[1] ?? candidates[0];
  const selectedTestCase =
    testCases.find((testCase) => testCase.id === selectedTestCaseId) ?? testCases[0];

  const resultA = results.find(
    (result) =>
      result.candidateId === candidateA?.id &&
      result.testCaseId === selectedTestCase?.id,
  );
  const resultB = results.find(
    (result) =>
      result.candidateId === candidateB?.id &&
      result.testCaseId === selectedTestCase?.id,
  );

  const reviewRows = useMemo(() => {
    return testCases
      .map((testCase) => {
        const left = results.find(
          (result) =>
            result.testCaseId === testCase.id && result.candidateId === candidateA?.id,
        );
        const right = results.find(
          (result) =>
            result.testCaseId === testCase.id && result.candidateId === candidateB?.id,
        );
        const leftScore = left?.compositeScore ?? 0;
        const rightScore = right?.compositeScore ?? 0;
        const errorCount = [left, right].filter((result) => Boolean(result?.errorText)).length;
        const bestScore = Math.max(leftScore, rightScore);

        return {
          testCase,
          left,
          right,
          errorCount,
          bestScore,
          delta: leftScore - rightScore,
        };
      })
      .sort((left, right) => {
        if (right.errorCount !== left.errorCount) {
          return right.errorCount - left.errorCount;
        }

        if (left.bestScore !== right.bestScore) {
          return left.bestScore - right.bestScore;
        }

        return left.testCase.position - right.testCase.position;
      });
  }, [candidateA?.id, candidateB?.id, results, testCases]);

  const focusCandidate =
    candidateA && !candidateA.isBaseline ? candidateA : candidateB ?? candidateA;

  return (
    <div className="grid gap-6 xl:grid-cols-[1.08fr_0.92fr]">
      <section className="space-y-6">
        <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-5">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <p className="font-display text-lg font-semibold tracking-tight text-white">
                Candidate Comparison
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                Compare two candidates on one selected test case and across the whole run.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-xs uppercase tracking-[0.22em] text-zinc-400">
              <ArrowRightLeft className="size-3.5" />
              Side by side
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="mb-2 text-xs uppercase tracking-[0.22em] text-zinc-500">
                Candidate A
              </p>
              <Select value={candidateA?.id} onChange={(event) => setCandidateAId(event.target.value)}>
                {candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <p className="mb-2 text-xs uppercase tracking-[0.22em] text-zinc-500">
                Candidate B
              </p>
              <Select value={candidateB?.id} onChange={(event) => setCandidateBId(event.target.value)}>
                {candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <p className="mb-2 text-xs uppercase tracking-[0.22em] text-zinc-500">
                Selected Case
              </p>
              <Select
                value={selectedTestCase?.id}
                onChange={(event) => setSelectedTestCaseId(event.target.value)}
              >
                {reviewRows.map(({ testCase }) => (
                  <option key={testCase.id} value={testCase.id}>
                    {testCase.label ?? `Case ${testCase.position + 1}`}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {[
              { candidate: candidateA, result: resultA },
              { candidate: candidateB, result: resultB },
            ].map(({ candidate, result }) => (
              <div
                key={candidate?.id}
                className="rounded-[24px] border border-white/10 bg-black/20 p-4"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-base font-medium text-white">
                      {candidate?.name}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {candidate?.isBaseline ? <Badge>Baseline</Badge> : null}
                      <Badge variant={result?.errorText ? "danger" : "success"}>
                        {result?.errorText
                          ? "Error"
                          : `Case score ${formatNumber(result?.compositeScore ?? 0, 3)}`}
                      </Badge>
                    </div>
                  </div>
                </div>

                <CandidateAggregate candidate={candidate} results={results} />

                <div className="mt-4 space-y-3 text-sm leading-6 text-zinc-300">
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-[0.22em] text-zinc-500">
                      Output
                    </p>
                    <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-3">
                      {result?.outputText || result?.errorText || "No output recorded."}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
                      <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Exact</p>
                      <p className="mt-2 text-white">
                        {result?.exactMatchScore === null || result?.exactMatchScore === undefined
                          ? "N/A"
                          : formatNumber(result.exactMatchScore, 3)}
                      </p>
                    </div>
                    <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
                      <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Rubric</p>
                      <p className="mt-2 text-white">
                        {result?.rubricScore === null || result?.rubricScore === undefined
                          ? "N/A"
                          : formatNumber(result.rubricScore, 3)}
                      </p>
                    </div>
                    <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
                      <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Cost</p>
                      <p className="mt-2 text-white">
                        {result && result.estimatedCostUsd > 0
                          ? formatCurrency(result.estimatedCostUsd)
                          : "Unpriced"}
                      </p>
                    </div>
                  </div>

                  {result?.judgeExplanation ? (
                    <div>
                      <p className="mb-1 text-xs uppercase tracking-[0.22em] text-zinc-500">
                        Judge Notes
                      </p>
                      <div className="rounded-[20px] border border-white/10 bg-white/[0.03] p-3">
                        {result.judgeExplanation}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {selectedTestCase ? (
            <div className="mt-6 rounded-[24px] border border-white/10 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Test Input</p>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-zinc-200">
                {selectedTestCase.inputText}
              </p>
              {selectedTestCase.expectedOutput ? (
                <>
                  <p className="mt-5 text-xs uppercase tracking-[0.22em] text-zinc-500">
                    Expected Output
                  </p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-zinc-200">
                    {selectedTestCase.expectedOutput}
                  </p>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        {resultA?.outputText && resultB?.outputText ? (
          <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="font-display text-lg font-semibold tracking-tight text-white">
                  Output Diff
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  Word-level difference between the two selected outputs.
                </p>
              </div>
              <Badge>{selectedTestCase?.label ?? "Selected case"}</Badge>
            </div>
            <DiffBlock before={resultA.outputText} after={resultB.outputText} />
          </div>
        ) : null}

        {baseline && focusCandidate ? (
          <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileDiff className="size-4 text-zinc-400" />
                <div>
                  <p className="font-display text-lg font-semibold tracking-tight text-white">
                    Prompt Diff
                  </p>
                  <p className="mt-1 text-sm text-zinc-400">
                    Baseline prompt against the currently focused non-baseline candidate.
                  </p>
                </div>
              </div>
              <Badge>{focusCandidate.name}</Badge>
            </div>
            <DiffBlock before={baseline.promptText} after={focusCandidate.promptText} />
          </div>
        ) : null}
      </section>

      <section className="rounded-[28px] border border-white/10 bg-white/[0.03] p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ListFilter className="size-4 text-zinc-400" />
            <div>
              <p className="font-display text-lg font-semibold tracking-tight text-white">
                Review Queue
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                Hard cases rise to the top: errors first, then the weakest scores.
              </p>
            </div>
          </div>
          <Badge>{reviewRows.length} cases</Badge>
        </div>

        <div className="space-y-3">
          {reviewRows.map(({ testCase, left, right, errorCount, delta }) => {
            const isSelected = testCase.id === selectedTestCase?.id;
            const deltaLabel = `${delta >= 0 ? "+" : ""}${formatNumber(delta, 3)}`;

            return (
              <button
                key={testCase.id}
                type="button"
                onClick={() => setSelectedTestCaseId(testCase.id)}
                className={`w-full rounded-[22px] border px-4 py-4 text-left transition ${
                  isSelected
                    ? "border-cyan-300/20 bg-cyan-400/10"
                    : "border-white/10 bg-black/20 hover:bg-white/[0.04]"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-base font-medium text-white">
                        {testCase.label ?? `Case ${testCase.position + 1}`}
                      </p>
                      {errorCount > 0 ? <Badge variant="danger">Error</Badge> : null}
                    </div>
                    <p className="mt-2 text-sm leading-6 text-zinc-400">
                      {truncateText(testCase.inputText, 110)}
                    </p>
                  </div>
                  <Badge variant={delta >= 0 ? "success" : "warning"}>{deltaLabel}</Badge>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
                    <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">
                      {candidateA?.name ?? "Candidate A"}
                    </p>
                    <p className="mt-2 text-white">
                      {formatNumber(left?.compositeScore ?? 0, 3)}
                    </p>
                  </div>
                  <div className="rounded-[18px] border border-white/10 bg-white/[0.03] p-3">
                    <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">
                      {candidateB?.name ?? "Candidate B"}
                    </p>
                    <p className="mt-2 text-white">
                      {formatNumber(right?.compositeScore ?? 0, 3)}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
