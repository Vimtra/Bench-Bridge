"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { ArrowLeftRight } from "lucide-react";
import { ActionForm, Field, FormAlert, Select, SubmitButton, type FormState } from "@/components/ui";
import { EMPLOYMENT_TYPES, VISA_TYPES } from "@/lib/constants";
import type { ParsedResume } from "@/lib/ai/resume-schema";
import { uploadResume } from "./actions";

export type CandidateFormValues = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  linkedin_url: string;
  location: string;
  willing_to_relocate: boolean;
  visa: string;
  work_types: string[];
  experience_years: string;
  primary_skill: string;
  skills: string;
  expected_rate: string;
  available_from: string;
  summary: string;
};

export const EMPTY_CANDIDATE: CandidateFormValues = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  linkedin_url: "",
  location: "",
  willing_to_relocate: false,
  visa: "",
  work_types: [],
  experience_years: "",
  primary_skill: "",
  skills: "",
  expected_rate: "",
  available_from: "",
  summary: "",
};

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  initial: CandidateFormValues;
  /** email can only be edited for records without a login */
  emailEditable: boolean;
  submitLabel: string;
  hidden?: Record<string, string>;
  currentResume?: { name: string; url: string | null } | null;
  /** extra content rendered above the submit button (e.g. job picker) */
  children?: React.ReactNode;
  /** staff "Add candidate": warn right after a resume upload if the person already exists */
  checkDuplicates?: boolean;
};

/** Merge AI-extracted fields into the form. Only fills blanks unless `overwrite`. */
function mergeParsed(v: CandidateFormValues, p: ParsedResume, overwrite: boolean): CandidateFormValues {
  const pick = (cur: string, next: string | number | null | undefined) =>
    next === null || next === undefined || next === "" ? cur : overwrite || !cur ? String(next) : cur;
  return {
    ...v,
    first_name: pick(v.first_name, p.first_name),
    last_name: pick(v.last_name, p.last_name),
    email: pick(v.email, p.email),
    phone: pick(v.phone, p.phone),
    linkedin_url: pick(v.linkedin_url, p.linkedin_url),
    location: pick(v.location, p.location),
    visa: pick(v.visa, p.visa),
    work_types: p.work_types.length && (overwrite || !v.work_types.length) ? p.work_types : v.work_types,
    experience_years: pick(v.experience_years, p.experience_years),
    primary_skill: pick(v.primary_skill, p.primary_skill),
    skills: p.skills.length && (overwrite || !v.skills) ? p.skills.join(", ") : v.skills,
    summary: pick(v.summary, p.summary),
  };
}

export function CandidateForm({
  action,
  initial,
  emailEditable,
  submitLabel,
  hidden,
  currentResume,
  children,
  checkDuplicates,
}: Props) {
  const [state, formAction] = useActionState(action, undefined);
  const [values, setValues] = useState(initial);
  const [formKey, setFormKey] = useState(0);
  const [pending, setPending] = useState<{ path: string; name: string } | null>(null);
  const [uploadMsg, setUploadMsg] = useState<FormState>(undefined);
  const [dupWarning, setDupWarning] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // After a successful save the server re-renders with the stored values: adopt them
  // (and drop the "new resume ready" notice, since it's now the current resume).
  const initialKey = JSON.stringify(initial) + (currentResume?.url ?? "");
  const [seenInitial, setSeenInitial] = useState(initialKey);
  if (initialKey !== seenInitial) {
    setSeenInitial(initialKey);
    setValues(initial);
    setPending(null);
    setUploadMsg(undefined);
    setFormKey((k) => k + 1);
  }

  /** Read what the user has typed so far, so autofill doesn't throw it away. */
  function currentValues(): CandidateFormValues {
    const form = formRef.current;
    if (!form) return values;
    const fd = new FormData(form);
    const s = (k: string) => String(fd.get(k) ?? "");
    return {
      first_name: s("first_name"),
      last_name: s("last_name"),
      email: emailEditable ? s("email") : values.email,
      phone: s("phone"),
      linkedin_url: s("linkedin_url"),
      location: s("location"),
      willing_to_relocate: fd.get("willing_to_relocate") === "on",
      visa: s("visa"),
      work_types: fd.getAll("work_types").map(String),
      experience_years: s("experience_years"),
      primary_skill: s("primary_skill"),
      skills: s("skills"),
      expected_rate: s("expected_rate"),
      available_from: s("available_from"),
      summary: s("summary"),
    };
  }

  function handleUpload(autofill: boolean) {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setUploadMsg({ error: "Choose a PDF or DOCX file first." });
      return;
    }
    const fd = new FormData();
    fd.set("resume", file);
    if (autofill) fd.set("autofill", "1");
    if (checkDuplicates) fd.set("check_duplicates", "1");
    startUpload(async () => {
      const res = await uploadResume(fd);
      if (res.error !== undefined) {
        setUploadMsg({ error: res.error });
        return;
      }
      setDupWarning(res.duplicateWarning);
      setPending({ path: res.pendingPath, name: res.filename });
      if (res.parsed) {
        setValues(mergeParsed(currentValues(), res.parsed, false));
        setFormKey((k) => k + 1); // re-render inputs with the new defaults
        setUploadMsg({ message: "Resume uploaded and the form was filled in. Please review before saving." });
      } else if (res.parseError) {
        setUploadMsg({ error: `Resume uploaded. ${res.parseError}` });
      } else {
        setUploadMsg({ message: "Resume uploaded. Click save to keep it." });
      }
      if (fileRef.current) fileRef.current.value = "";
    });
  }

  const v = values;
  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-1 font-semibold">Resume</h2>
        <p className="mb-3 text-sm text-gray-600">
          PDF or Word (.docx), up to 4 MB. Use <strong>Upload &amp; auto-fill</strong> to fill the form from the
          resume with AI.
        </p>
        {currentResume && !pending && (
          <p className="mb-3 text-sm">
            Current:{" "}
            {currentResume.url ? (
              <a href={currentResume.url} className="text-blue-700 hover:underline" target="_blank" rel="noreferrer">
                {currentResume.name}
              </a>
            ) : (
              currentResume.name
            )}
          </p>
        )}
        {pending && (
          <p className="mb-3 text-sm text-green-800">
            New resume ready: <strong>{pending.name}</strong> (saved when you click &quot;{submitLabel}&quot;)
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="text-sm"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => handleUpload(true)}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {uploading ? "Working…" : "Upload & auto-fill"}
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => handleUpload(false)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-60"
          >
            Upload only
          </button>
        </div>
        <div className="mt-3 space-y-2">
          <FormAlert state={uploadMsg} />
          {dupWarning && <FormAlert state={{ error: `Possible duplicate: ${dupWarning}` }} />}
        </div>
      </section>

      <ActionForm
        ref={formRef}
        key={formKey}
        action={formAction}
        className="space-y-5 rounded-lg border border-gray-200 bg-white p-5"
      >
        {Object.entries(hidden ?? {}).map(([k, val]) => (
          <input key={k} type="hidden" name={k} value={val} />
        ))}
        {pending && <input type="hidden" name="pending_resume_path" value={pending.path} />}

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="First name" name="first_name" defaultValue={v.first_name} required />
          <div>
            <Field label="Last name" name="last_name" defaultValue={v.last_name} required />
            <button
              type="button"
              onClick={() => {
                const cur = currentValues();
                setValues({ ...cur, first_name: cur.last_name, last_name: cur.first_name });
                setFormKey((k) => k + 1);
              }}
              className="mt-1 inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
            >
              <ArrowLeftRight className="h-3 w-3" aria-hidden />
              Swap first and last name
            </button>
          </div>
          {emailEditable ? (
            <Field label="Email" name="email" type="email" defaultValue={v.email} required />
          ) : (
            <Field label="Email" name="email_display" defaultValue={v.email} disabled hint="Login email (can't be changed here)" />
          )}
          <Field label="Phone" name="phone" type="tel" defaultValue={v.phone} required placeholder="(555) 123-4567" />
          <Field
            label="LinkedIn URL"
            name="linkedin_url"
            defaultValue={v.linkedin_url}
            placeholder="https://www.linkedin.com/in/…"
            required
          />
          <Field label="Current location" name="location" defaultValue={v.location} placeholder="Dallas, TX" />
          <Select label="Visa / work authorization" name="visa" defaultValue={v.visa}>
            <option value="">— Select —</option>
            {VISA_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Field
            label="Total experience (years)"
            name="experience_years"
            type="number"
            min={0}
            step="0.5"
            defaultValue={v.experience_years}
          />
          <Field
            label="Primary skill / role"
            name="primary_skill"
            defaultValue={v.primary_skill}
            placeholder="Java Full Stack Developer"
          />
          <Field
            label="Expected rate ($/hr)"
            name="expected_rate"
            type="number"
            min={0}
            step="0.01"
            defaultValue={v.expected_rate}
          />
          <Field label="Available from" name="available_from" type="date" defaultValue={v.available_from} />
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="willing_to_relocate" defaultChecked={v.willing_to_relocate} />
            Willing to relocate
          </label>
        </div>

        <Field
          label="Skills"
          name="skills"
          defaultValue={v.skills}
          placeholder="Java, Spring Boot, AWS, React"
          hint="Comma-separated."
        />

        <fieldset>
          <legend className="mb-1 text-sm font-medium text-gray-700">
            Employment types<span className="text-red-500"> *</span>
            <span className="ml-1 font-normal text-gray-500">(pick at least one)</span>
          </legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {EMPLOYMENT_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" name="work_types" value={t} defaultChecked={v.work_types.includes(t)} />
                {t}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Professional summary</span>
          <textarea
            name="summary"
            rows={4}
            defaultValue={v.summary}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
          />
        </label>

        {children}

        <FormAlert state={state} />
        {state?.confirm && (
          <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <input type="checkbox" name="confirm_different_person" />
            This is a different person. Add them anyway.
          </label>
        )}
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </ActionForm>
    </div>
  );
}
