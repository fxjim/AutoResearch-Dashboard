"use client";

import { useActionState } from "react";

import {
  type ActionState,
  runExperimentAction,
} from "@/app/actions/experiments";
import { Button } from "@/components/ui/button";

const initialState: ActionState = {};

type RunExperimentFormProps = {
  experimentId: string;
  disabled?: boolean;
};

export function RunExperimentForm({
  experimentId,
  disabled = false,
}: RunExperimentFormProps) {
  const [state, formAction, isPending] = useActionState(
    runExperimentAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="experimentId" value={experimentId} />
      <Button type="submit" size="lg" disabled={disabled || isPending}>
        {isPending ? "Running..." : "Run Experiment"}
      </Button>
      {state.error ? (
        <p className="text-sm text-rose-200">{state.error}</p>
      ) : null}
    </form>
  );
}

