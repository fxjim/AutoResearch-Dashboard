import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Database, Sparkles, WandSparkles } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { RunExperimentForm } from "@/components/experiments/run-experiment-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getExperimentDetail } from "@/lib/queries";
import { formatCurrency, formatDateTime, formatEnumLabel } from "@/lib/utils";

export default async function ExperimentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const experiment = await getExperimentDetail(id);

  if (!experiment) {
    notFound();
  }

  const latestRun = experiment.runs[0];
  const baselineCandidate =
    experiment.candidates.find((candidate) => candidate.isBaseline) ??
    experiment.candidates[0];
  const missingApiKey = !process.env[experiment.providerConfig.apiKeyEnvVar];

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="panel flex flex-col gap-5 p-6 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>
                {experiment.scoreConfig ? formatEnumLabel(experiment.scoreConfig.mode) : "Unscored"}
              </Badge>
              {experiment.winnerCandidate ? (
                <Badge variant="success">
                  Saved selection · {experiment.winnerCandidate.name}
                </Badge>
              ) : null}
              {missingApiKey ? (
                <Badge variant="warning">
                  Missing {experiment.providerConfig.apiKeyEnvVar}
                </Badge>
              ) : null}
            </div>
            <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white">
              {experiment.name}
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-zinc-400">
              {experiment.description || "No description yet."}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <RunExperimentForm experimentId={experiment.id} disabled={missingApiKey} />
            {latestRun ? (
              <Link href={`/runs/${latestRun.id}`}>
                <Button variant="secondary" className="w-full gap-2">
                  Open Latest Results
                  <ArrowRight className="size-4" />
                </Button>
              </Link>
            ) : null}
          </div>
        </section>

        <section className="grid gap-5 xl:grid-cols-4">
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Dataset</p>
            <p className="mt-2 font-display text-2xl text-white">
              {experiment.dataset?.rowCount ?? 0}
            </p>
            <p className="mt-3 text-sm leading-6 text-zinc-400">
              {experiment.dataset?.name ?? "No dataset"}
            </p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Candidates</p>
            <p className="mt-2 font-display text-2xl text-white">
              {experiment.candidates.length}
            </p>
            <p className="mt-3 text-sm leading-6 text-zinc-400">
              Baseline plus prompt variants
            </p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Provider</p>
            <p className="mt-2 font-display text-2xl text-white">
              {experiment.providerConfig.model}
            </p>
            <p className="mt-3 text-sm leading-6 text-zinc-400">
              {experiment.providerConfig.baseUrl}
            </p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Latest Cost</p>
            <p className="mt-2 font-display text-2xl text-white">
              {latestRun ? formatCurrency(latestRun.estimatedCostUsd) : "No runs"}
            </p>
            <p className="mt-3 text-sm leading-6 text-zinc-400">
              {latestRun ? formatEnumLabel(latestRun.status) : "Ready to run"}
            </p>
          </div>
        </section>

        <section className="grid gap-5 xl:grid-cols-3">
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Scoring Mode</p>
            <p className="mt-2 text-base text-white">
              {experiment.scoreConfig ? formatEnumLabel(experiment.scoreConfig.mode) : "Not configured"}
            </p>
            <p className="mt-2 text-sm text-zinc-500">
              Pass threshold {((experiment.scoreConfig?.passThreshold ?? 0) * 100).toFixed(0)}%
            </p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Provider Config</p>
            <p className="mt-2 text-base text-white">{experiment.providerConfig.name}</p>
            <p className="mt-2 text-sm text-zinc-500">
              Env var: {experiment.providerConfig.apiKeyEnvVar}
            </p>
          </div>
          <div className="panel p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Dataset Format</p>
            <p className="mt-2 text-base text-white">{formatEnumLabel(experiment.dataset?.format ?? "JSON")}</p>
            <p className="mt-2 text-sm text-zinc-500">
              {experiment.dataset?.rowCount ?? 0} rows imported
            </p>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-6">
            <div className="panel p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-cyan-400/10 text-cyan-100">
                  <WandSparkles className="size-5" />
                </div>
                <div>
                  <h2 className="panel-title">Baseline Prompt</h2>
                  <p className="text-sm text-zinc-500">Auto-created baseline candidate</p>
                </div>
              </div>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-[24px] border border-white/10 bg-black/20 p-4 text-sm leading-7 text-zinc-200">
                {baselineCandidate?.promptText ?? "No baseline prompt found."}
              </pre>
            </div>

            <div className="panel p-6">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-white/6 text-zinc-200">
                  <Sparkles className="size-5" />
                </div>
                <div>
                  <h2 className="panel-title">Candidate Variants</h2>
                  <p className="text-sm text-zinc-500">
                    These prompts are compared on every run.
                  </p>
                </div>
              </div>
              <div className="space-y-4">
                {experiment.candidates.map((candidate) => (
                  <div
                    key={candidate.id}
                    className="rounded-[24px] border border-white/10 bg-black/20 p-4"
                  >
                    <div className="mb-3 flex items-center gap-2">
                      <p className="font-display text-base font-medium text-white">
                        {candidate.name}
                      </p>
                      {candidate.isBaseline ? <Badge>Baseline</Badge> : null}
                    </div>
                    <pre className="overflow-x-auto whitespace-pre-wrap text-sm leading-7 text-zinc-300">
                      {candidate.promptText}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="panel p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-white/6 text-zinc-200">
                  <Database className="size-5" />
                </div>
                <div>
                  <h2 className="panel-title">Dataset Preview</h2>
                  <p className="text-sm text-zinc-500">
                    First few test cases from the imported dataset
                  </p>
                </div>
              </div>
              <div className="space-y-4">
                {experiment.dataset?.testCases.map((testCase) => (
                  <div
                    key={testCase.id}
                    className="rounded-[24px] border border-white/10 bg-black/20 p-4"
                  >
                    <p className="font-display text-sm font-medium text-white">
                      {testCase.label ?? `Case ${testCase.position + 1}`}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-zinc-300">{testCase.inputText}</p>
                    {testCase.expectedOutput ? (
                      <p className="mt-3 text-sm leading-6 text-zinc-500">
                        Expected: {testCase.expectedOutput}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            <div className="panel p-6">
              <h2 className="panel-title">Run History</h2>
              <div className="mt-4 space-y-3">
                {experiment.runs.length === 0 ? (
                  <p className="text-sm text-zinc-400">No runs yet.</p>
                ) : (
                  experiment.runs.map((run) => (
                    <Link
                      key={run.id}
                      href={`/runs/${run.id}`}
                      className="flex items-center justify-between rounded-[22px] border border-white/10 bg-black/20 px-4 py-4 transition hover:border-cyan-300/20"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">
                          {formatEnumLabel(run.status)}
                        </p>
                        <p className="mt-1 text-sm text-zinc-500">
                          {formatDateTime(run.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-zinc-200">
                          {formatCurrency(run.estimatedCostUsd)}
                        </p>
                        <p className="mt-1 text-sm text-zinc-500">
                          {run.estimatedInputTokens + run.estimatedOutputTokens} tokens
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
