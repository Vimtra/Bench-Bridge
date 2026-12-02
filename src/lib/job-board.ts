import "server-only";
import type { WorkMode } from "@/lib/constants";

/** A row of the candidate-safe `job_board` view (no vendor, client, bill rate or contact). */
export type BoardJob = {
  id: string;
  title: string;
  description: string;
  skills: string[];
  experience_min: number | null;
  location: string | null;
  work_mode: WorkMode;
  employment_types: string[];
  visa_allowed: string[];
  duration: string | null;
  positions: number;
  candidate_pay_rate: number | null;
  created_at: string;
};

export const BOARD_COLUMNS =
  "id, title, description, skills, experience_min, location, work_mode, employment_types, visa_allowed, duration, positions, candidate_pay_rate, created_at";

/**
 * Same masking as SQL mask_term() in the job_board view: hide the end client and the
 * vendor's name if a vendor typed them into a title/description. Use for any job text
 * shown or sent to candidates outside the job_board view (e.g. notifications).
 */
export function maskJobText(text: string, endClient: string | null | undefined, vendorName: string | null | undefined): string {
  const mask = (t: string, needle: string | null | undefined, replacement: string) => {
    const n = (needle ?? "").trim();
    if (n.length < 2) return t;
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return t.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "giu"), replacement);
  };
  // Publicly, vendors are called "Recruiters".
  return mask(mask(text, endClient, "[Client]"), vendorName, "[Recruiter]");
}

/** Escape user input for a PostgREST ilike filter inside .or(). */
export function ilikeTerm(q: string): string {
  return `%${q.replace(/[%_,()\\]/g, " ").trim()}%`;
}
