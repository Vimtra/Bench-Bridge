"use client";

import { useActionState, useState } from "react";
import { ActionForm, Field, FormAlert, SubmitButton } from "@/components/ui";
import { inviteColleague, newColleagueLink, updateCompany, type LinkState } from "./actions";

export function CompanyForm({ name, website }: { name: string; website: string | null }) {
  const [state, action] = useActionState(updateCompany, undefined);
  return (
    <ActionForm action={action} className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="font-semibold">Company details</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Company name" name="name" defaultValue={name} required />
        <Field label="Website" name="website" defaultValue={website ?? ""} placeholder="acme.com" />
      </div>
      <FormAlert state={state} />
      <SubmitButton pendingText="Saving…">Save</SubmitButton>
    </ActionForm>
  );
}

export function InviteForm() {
  const [state, action] = useActionState(inviteColleague, undefined);
  return (
    <ActionForm action={action} className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
      <div>
        <h2 className="font-semibold">Invite a colleague</h2>
        <p className="text-sm text-gray-600">
          They join your company and see the same jobs. You will get a sign-in link to send them.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Full name" name="full_name" required />
        <Field label="Email" name="email" type="email" required />
        <Field label="Phone" name="phone" type="tel" />
      </div>
      <LinkResult state={state} />
      <SubmitButton pendingText="Inviting…">Create account &amp; get link</SubmitButton>
    </ActionForm>
  );
}

export function NewLinkButton({ userId }: { userId: string }) {
  const [state, action] = useActionState(newColleagueLink, undefined);
  return (
    <ActionForm action={action} className="space-y-2">
      <input type="hidden" name="user_id" value={userId} />
      <button type="submit" className="text-sm text-blue-700 hover:underline">
        New sign-in link
      </button>
      <LinkResult state={state} />
    </ActionForm>
  );
}

function LinkResult({ state }: { state: LinkState }) {
  const [copied, setCopied] = useState(false);
  if (!state) return null;
  if (state.error || !state.link) return <FormAlert state={state} />;
  return (
    <div className="space-y-2 rounded-lg bg-green-50 p-3 text-sm text-green-900">
      <p>{state.message}</p>
      <div className="flex gap-2">
        <input
          readOnly
          value={state.link}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded border border-green-300 bg-white px-2 py-1 font-mono text-xs"
        />
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(state.link!);
            setCopied(true);
          }}
          className="rounded border border-green-400 bg-white px-3 py-1 text-xs hover:bg-green-100"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="text-xs text-green-800">
        Send it privately (it signs them in). It works once and expires after the Supabase OTP expiry
        (1 hour by default). Do not open it yourself: it would sign you out.
      </p>
    </div>
  );
}
