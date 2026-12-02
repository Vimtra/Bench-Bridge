"use client";

import { useActionState } from "react";
import { ActionForm, Field, FormAlert, SubmitButton } from "@/components/ui";
import type { Settings } from "@/lib/settings";
import { saveSettings } from "./actions";

const PLACEHOLDERS =
  "{{company}} {{candidate_name}} {{job_title}} {{pay_rate}} {{bill_rate}} {{recruiter_name}} {{summary}} {{skills}} {{experience}} {{visa}} {{location}} {{availability}} {{link}}";

function TemplateArea({ label, name, value, hint }: { label: string; name: string; value: string; hint: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-gray-700">{label}</span>
      <textarea
        name={name}
        defaultValue={value}
        rows={10}
        required
        className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none"
      />
      <span className="mt-1 block text-xs text-gray-500">{hint}</span>
    </label>
  );
}

export function SettingsForm({ settings }: { settings: Settings }) {
  const [state, action] = useActionState(saveSettings, undefined);
  return (
    <ActionForm action={action} className="space-y-5 rounded-lg border border-gray-200 bg-white p-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Field
          label="Company name"
          name="company_name"
          defaultValue={settings.company_name}
          hint="Used in RTR requests and emails to vendors."
          required
        />
        <Field
          label="Duplicate end-client window (days)"
          name="duplicate_client_window_days"
          type="number"
          min={0}
          defaultValue={settings.duplicate_client_window_days}
          hint="Warn when a candidate goes to the same end client through a different vendor within this many days."
          required
        />
      </div>
      <TemplateArea
        label="RTR request email (to candidate)"
        name="rtr_email_template"
        value={settings.rtr_email_template}
        hint={`Placeholders: ${PLACEHOLDERS}`}
      />
      <TemplateArea
        label="Submission email body (Gmail draft to vendor)"
        name="vendor_email_template"
        value={settings.vendor_email_template}
        hint={`Placeholders: ${PLACEHOLDERS}`}
      />
      <FormAlert state={state} />
      <SubmitButton pendingText="Saving…">Save settings</SubmitButton>
    </ActionForm>
  );
}
