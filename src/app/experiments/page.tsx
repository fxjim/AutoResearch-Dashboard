import Link from "next/link";
import { ArrowRight, FlaskConical } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getExperimentsList } from "@/lib/queries";
import { formatCurrency, formatEnumLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ExperimentsPage() {
  const experiments = await getExperimentsList();

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="panel flex flex-col gap-4 p-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-cyan-200/70">
              Local Dashboard
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white">
              Experiment loops at a glance
            </h1>
            <p className="panel-copy mt-3 max-w-2xl">
              Create prompt experiments, run variants against imported datasets, and promote winners without leaving localhost.
            </p>
          </div>
          <Link href="/experiments/new">
            <Button size="lg">New Experiment</Button>
          </Link>
        </section>

        {experiments.length === 0 ? (
          <section className="panel flex min-h-[420px] flex-col items-center justify-center p-10 text-center">
            <div className="flex size-16 items-center justify-center rounded-[24px] bg-cyan-400/10 text-cyan-100">
              <FlaskConical className="size-7" />
            </div>
            <h2 className="mt-6 font-display text-2xl font-semibold tracking-tight text-white">
              No experiments yet
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-7 text-zinc-400">
              Start with a baseline prompt, import a dataset, choose a provider, and compare candidates in one run.
            </p>
            <Link href="/experiments/new" className="mt-6">
              <Button>Create the first experiment</Button>
            </Link>
          </section>
        ) : (
          <section className="grid gap-5 xl:grid-cols-2">
            {experiments.map((experiment) => {
              const latestRun = experiment.runs[0];
              const missingEnvVar = !process.env[experiment.providerConfig.apiKeyEnvVar];

              return (
                <Link
                  key={experiment.id}
                  href={`/experiments/${experiment.id}`}
                  className="panel group p-6 transition hover:border-cyan-300/20 hover:bg-cyan-400/[0.03]"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge>
                          {experiment.scoreConfig
                            ? formatEnumLabel(experiment.scoreConfig.mode)
                            : "Unscored"}
                        </Badge>
                        {experiment.winnerCandidate ? (
                          <Badge variant="success">
                            Saved selection · {experiment.winnerCandidate.name}
                          </Badge>
                        ) : null}
                        {missingEnvVar ? <Badge variant="warning">Missing API Key</Badge> : null}
                      </div>
                      <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-white">
                        {experiment.name}
                      </h2>
                      <p className="mt-3 text-sm leading-7 text-zinc-400">
                        {experiment.description || "No description yet."}
                      </p>
                    </div>
                    <ArrowRight className="size-5 text-zinc-500 transition group-hover:text-cyan-100" />
                  </div>

                  <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                      <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Dataset</p>
                      <p className="mt-2 text-base text-white">
                        {experiment.dataset?.rowCount ?? 0} cases
                      </p>
                    </div>
                    <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                      <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Candidates</p>
                      <p className="mt-2 text-base text-white">{experiment.candidates.length}</p>
                    </div>
                    <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                      <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Provider</p>
                      <p className="mt-2 text-base text-white">{experiment.providerConfig.model}</p>
                    </div>
                    <div className="rounded-[22px] border border-white/10 bg-black/20 p-4">
                      <p className="text-xs uppercase tracking-[0.22em] text-zinc-500">Latest Cost</p>
                      <p className="mt-2 text-base text-white">
                        {latestRun ? formatCurrency(latestRun.estimatedCostUsd) : "No runs"}
                      </p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </section>
        )}
      </div>
    </AppShell>
  );
}
