"use client";

import { useActionState } from "react";
import { ActionForm, Field, FormAlert, Select, SubmitButton, type FormState } from "@/components/ui";
import { EMPLOYMENT_TYPES, VISA_TYPES, WORK_MODES } from "@/lib/constants";
import { saveJob } from "./actions";

export type JobFormValues = {
  id?: string;
  title?: string;
  description?: string;
  end_client?: string | null;
  skills?: string[];
  experience_min?: number | null;
  location?: string | null;
  work_mode?: string;
  employment_types?: string[];
  visa_allowed?: string[];
  duration?: string | null;
  positions?: number;
  max_bill_rate?: number | null;
  contact_email?: string | null;
};

export function JobForm({
  job,
  defaultEmail,
  action: saveAction = saveJob,
}: {
  job?: JobFormValues;
  defaultEmail: string;
  /** Defaults to the vendor's saveJob; admin passes its own. */
  action?: (prev: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, action] = useActionState(saveAction, undefined);
  const isEdit = Boolean(job?.id);

  return (
    <ActionForm action={action} className="space-y-5 rounded-lg border border-gray-200 bg-white p-5">
      {isEdit && <input type="hidden" name="id" value={job!.id} />}

      <Field label="Job title" name="title" defaultValue={job?.title} placeholder="Senior Java Developer" required />

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-700">Job description</span>
        <textarea
          name="description"
          rows={8}
          defaultValue={job?.description ?? ""}
          placeholder="Responsibilities, must-have skills, interview process…"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
        />
      </label>

      <div className="grid gap-4 md:grid-cols-2">
        <Field
          label="End client"
          name="end_client"
          defaultValue={job?.end_client ?? ""}
          hint="Never shown to candidates."
        />
        <Field
          label="Skills"
          name="skills"
          defaultValue={(job?.skills ?? []).join(", ")}
          placeholder="Java, Spring Boot, AWS"
          hint="Comma-separated."
        />
        <Field label="Location" name="location" defaultValue={job?.location ?? ""} placeholder="Dallas, TX" />
        <Select label="Work mode" name="work_mode" defaultValue={job?.work_mode ?? "onsite"} required>
          {WORK_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
        <Field
          label="Minimum experience (years)"
          name="experience_min"
          type="number"
          min={0}
          step="0.5"
          defaultValue={job?.experience_min ?? ""}
        />
        <Field label="Duration" name="duration" defaultValue={job?.duration ?? ""} placeholder="12 months+" />
        <Field
          label="Max bill rate ($/hr)"
          name="max_bill_rate"
          type="number"
          min={0}
          step="0.01"
          defaultValue={job?.max_bill_rate ?? ""}
        />
        <Field label="Positions" name="positions" type="number" min={1} defaultValue={job?.positions ?? 1} />
        <Field
          label="Contact email for submissions"
          name="contact_email"
          type="email"
          defaultValue={job?.contact_email ?? defaultEmail}
          hint="Recruiters send resumes here."
        />
      </div>

      <CheckboxGroup
        label="Employment type"
        name="employment_types"
        options={EMPLOYMENT_TYPES}
        selected={job?.employment_types ?? ["C2C"]}
        required
      />
      <CheckboxGroup
        label="Visa / work authorization accepted"
        name="visa_allowed"
        options={VISA_TYPES}
        selected={job?.visa_allowed ?? []}
        hint="Leave all unchecked if any is fine."
      />

      <FormAlert state={state} />
      <SubmitButton pendingText="Saving…">{isEdit ? "Save changes" : "Post job"}</SubmitButton>
    </ActionForm>
  );
}

function CheckboxGroup({
  label,
  name,
  options,
  selected,
  hint,
  required,
}: {
  label: string;
  name: string;
  options: readonly string[];
  selected: string[];
  hint?: string;
  required?: boolean;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-gray-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map((o) => (
          <label key={o} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name={name} value={o} defaultChecked={selected.includes(o)} />
            {o}
          </label>
        ))}
      </div>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </fieldset>
  );
}
