"use client";

import { useActionState } from "react";
import { ActionForm, Field, FormAlert, Select, SubmitButton } from "@/components/ui";
import { reassignCandidate } from "./actions";

export function ReassignForm({
  candidateId,
  ownerId,
  recruiters,
}: {
  candidateId: string;
  ownerId: string | null;
  recruiters: { id: string; full_name: string }[];
}) {
  const [state, action] = useActionState(reassignCandidate, undefined);
  return (
    <ActionForm action={action} className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="font-semibold">Reassign / release</h2>
      <input type="hidden" name="candidate_id" value={candidateId} />
      <Select label="New owner" name="new_owner" defaultValue={ownerId ?? "release"}>
        <option value="release">— Release (unclaimed) —</option>
        {recruiters.map((r) => (
          <option key={r.id} value={r.id}>
            {r.full_name || r.id}
          </option>
        ))}
      </Select>
      <Field label="Reason" name="reason" placeholder="e.g. recruiter left, workload balance" />
      <FormAlert state={state} />
      <SubmitButton pendingText="Saving…">Change owner</SubmitButton>
    </ActionForm>
  );
}
