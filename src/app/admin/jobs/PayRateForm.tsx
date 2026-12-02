"use client";

import { ActionForm } from "@/components/ui";

import { useActionState } from "react";
import { setCandidatePayRate } from "./actions";

export function PayRateForm({ jobId, value }: { jobId: string; value: number | null }) {
  const [state, action, pending] = useActionState(setCandidatePayRate, undefined);
  return (
    <ActionForm action={action} className="flex items-center gap-1">
      <input type="hidden" name="id" value={jobId} />
      <span className="text-gray-500">$</span>
      <input
        name="candidate_pay_rate"
        type="number"
        min={0}
        step="0.01"
        defaultValue={value ?? ""}
        placeholder="—"
        aria-label="Candidate pay rate per hour"
        className="w-20 rounded border border-gray-300 px-2 py-1 text-sm"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-60"
      >
        {pending ? "…" : "Save"}
      </button>
      {state?.error && <span className="text-xs text-red-600">{state.error}</span>}
      {state?.message && <span className="text-xs text-green-700">{state.message}</span>}
    </ActionForm>
  );
}
