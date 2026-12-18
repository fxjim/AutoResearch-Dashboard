import { AppShell } from "@/components/layout/app-shell";
import { ExperimentWizard } from "@/components/experiments/experiment-wizard";
import { getProviderConfigs } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function NewExperimentPage() {
  const providerConfigs = (await getProviderConfigs()).map((provider) => ({
    id: provider.id,
    name: provider.name,
    model: provider.model,
    baseUrl: provider.baseUrl,
    apiKeyEnvVar: provider.apiKeyEnvVar,
    inputCostPer1M: provider.inputCostPer1M,
    outputCostPer1M: provider.outputCostPer1M,
    hasApiKey: Boolean(process.env[provider.apiKeyEnvVar]),
  }));

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="panel p-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-cyan-200/70">
            New Experiment Wizard
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white">
            Set up a run-ready experiment
          </h1>
          <p className="panel-copy mt-3 max-w-3xl">
            This MVP keeps the surface area narrow: prompt-based experiments, one dataset, one reusable provider config, and multiple candidate prompt variants.
          </p>
        </section>

        <ExperimentWizard providerConfigs={providerConfigs} />
      </div>
    </AppShell>
  );
}
