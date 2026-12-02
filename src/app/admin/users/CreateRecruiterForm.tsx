"use client";

import { useActionState } from "react";
import { ActionForm, Field, FormAlert, Select, SubmitButton } from "@/components/ui";
import { createRecruiter } from "./actions";

export function CreateRecruiterForm() {
  const [state, action] = useActionState(createRecruiter, undefined);
  return (
    <ActionForm action={action} className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="font-semibold">Add a team member</h2>
      <p className="-mt-2 text-sm text-gray-500">Bench sales managers can also see the unclaimed queue and assign candidates to recruiters.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Select label="Role" name="role" defaultValue="recruiter">
          <option value="recruiter">Bench sales recruiter</option>
          <option value="manager">Bench sales manager</option>
        </Select>
        <Field label="Full name" name="full_name" required />
        <Field label="Email" name="email" type="email" required />
        <Field label="Phone" name="phone" type="tel" />
        <Field
          label="Temporary password"
          name="password"
          type="text"
          minLength={8}
          autoComplete="off"
          hint="They can change it after signing in."
          required
        />
      </div>
      <FormAlert state={state} />
      <SubmitButton pendingText="Creating…">Create account</SubmitButton>
    </ActionForm>
  );
}
