import type { Candidate } from "@/lib/candidates";
import type { CandidateFormValues } from "./CandidateForm";

/** DB row → form defaults (strings for inputs). */
export function toFormValues(c: Candidate): CandidateFormValues {
  const s = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  return {
    first_name: c.first_name,
    last_name: c.last_name,
    email: s(c.email),
    phone: s(c.phone),
    linkedin_url: s(c.linkedin_url),
    location: s(c.location),
    willing_to_relocate: c.willing_to_relocate,
    visa: s(c.visa),
    work_types: c.work_types ?? [],
    experience_years: s(c.experience_years),
    primary_skill: s(c.primary_skill),
    skills: (c.skills ?? []).join(", "),
    expected_rate: s(c.expected_rate),
    available_from: s(c.available_from),
    summary: s(c.summary),
  };
}
