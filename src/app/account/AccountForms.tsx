"use client";

import { useActionState } from "react";
import { ActionForm, Field, FormAlert, SubmitButton } from "@/components/ui";
import { changePassword, updateProfile } from "./actions";

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string | null }) {
  const [state, action] = useActionState(updateProfile, undefined);
  return (
    <ActionForm action={action} className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="font-semibold">Your details</h2>
      <Field label="Full name" name="full_name" defaultValue={fullName} required />
      <Field label="Phone" name="phone" type="tel" defaultValue={phone ?? ""} />
      <FormAlert state={state} />
      <SubmitButton pendingText="Saving…">Save</SubmitButton>
    </ActionForm>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePassword, undefined);
  return (
    <ActionForm action={action} className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="font-semibold">Change password</h2>
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      <Field
        label="Confirm new password"
        name="confirm_password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        required
      />
      <FormAlert state={state} />
      <SubmitButton pendingText="Updating…">Update password</SubmitButton>
    </ActionForm>
  );
}
