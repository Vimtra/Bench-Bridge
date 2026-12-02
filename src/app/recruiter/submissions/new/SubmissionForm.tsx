"use client";

import { useActionState, useState } from "react";
import { ActionForm, Field, FormAlert, SubmitButton } from "@/components/ui";
import { createSubmission } from "../actions";

export function SubmissionForm({
  candidateId,
  jobId,
  applicationId,
  defaultPay,
  defaultBill,
  maxBill,
  needsOverride,
  hasLogin,
}: {
  candidateId: string;
  jobId: string;
  applicationId: string | null;
  defaultPay: number | null;
  defaultBill: number | null;
  maxBill: number | null;
  needsOverride: boolean;
  hasLogin: boolean;
}) {
  const [state, action] = useActionState(createSubmission, undefined);
  const [pay, setPay] = useState(defaultPay?.toString() ?? "");
  const [bill, setBill] = useState(defaultBill?.toString() ?? "");
  const margin = pay && bill ? Number(bill) - Number(pay) : null;
  const overMax = maxBill != null && bill !== "" && Number(bill) > maxBill;

  return (
    <ActionForm action={action} className="space-y-4 rounded-lg border border-gray-200 bg-white p-5">
      <input type="hidden" name="candidate_id" value={candidateId} />
      <input type="hidden" name="job_id" value={jobId} />
      {applicationId && <input type="hidden" name="application_id" value={applicationId} />}

      <div className="grid gap-4 md:grid-cols-3">
        <Field
          label="Candidate pay rate ($/hr)"
          name="pay_rate"
          type="number"
          min={0}
          step="0.01"
          value={pay}
          onChange={(e) => setPay(e.target.value)}
          required
        />
        <Field
          label="Submitted bill rate ($/hr)"
          name="bill_rate"
          type="number"
          min={0}
          step="0.01"
          value={bill}
          onChange={(e) => setBill(e.target.value)}
          hint={maxBill != null ? `Vendor max: $${maxBill}/hr` : undefined}
          required
        />
        <div>
          <span className="mb-1 block text-sm font-medium text-gray-700">Margin</span>
          <p className={`py-2 text-lg font-semibold ${margin != null && margin < 0 ? "text-red-600" : ""}`}>
            {margin == null || Number.isNaN(margin) ? "—" : `$${margin.toFixed(2)}/hr`}
          </p>
        </div>
      </div>
      {overMax && <p className="text-sm text-amber-700">The bill rate is above the vendor&apos;s max bill rate.</p>}

      {needsOverride && (
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-red-700">
            Reason for submitting again to the same end client *
          </span>
          <textarea
            name="dup_override_reason"
            rows={2}
            required
            className="w-full rounded-lg border border-red-300 px-3 py-2 text-sm"
            placeholder="e.g. Different role / previous submission expired / vendor asked"
          />
        </label>
      )}

      <p className="text-sm text-gray-600">
        Next: {hasLogin
          ? "the candidate gets an in-portal request to approve representation (RTR) at this pay rate."
          : "this candidate has no login, so an RTR email is sent. Upload their signed RTR on the next page."}
      </p>

      <FormAlert state={state} />
      <SubmitButton pendingText="Creating…">Create submission &amp; request RTR</SubmitButton>
    </ActionForm>
  );
}
