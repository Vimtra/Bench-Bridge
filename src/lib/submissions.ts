import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatRate } from "@/lib/constants";

export type SubmissionStatus =
  | "rtr_pending"
  | "rtr_declined"
  | "submitted"
  | "interview"
  | "selected"
  | "rejected"
  | "withdrawn";

export type Submission = {
  id: string;
  candidate_id: string;
  job_id: string;
  recruiter_id: string;
  application_id: string | null;
  pay_rate: number | null;
  bill_rate: number | null;
  margin: number | null;
  status: SubmissionStatus;
  rtr_status: "pending" | "accepted" | "declined" | "uploaded";
  rtr_at: string | null;
  rtr_ip: string | null;
  rtr_file_path: string | null;
  dup_override_reason: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
};

export const rtrGiven = (s: Pick<Submission, "rtr_status">) => s.rtr_status === "accepted" || s.rtr_status === "uploaded";

/** Statuses a recruiter can move a sent submission to. */
export const PIPELINE_STEPS: { value: SubmissionStatus; label: string }[] = [
  { value: "submitted", label: "Submitted" },
  { value: "interview", label: "Interview" },
  { value: "selected", label: "Selected" },
  { value: "rejected", label: "Rejected" },
  { value: "withdrawn", label: "Withdrawn" },
];

/** What the candidate sees for each internal status (mirrors the my_applications view). */
export const CANDIDATE_STATUS: Record<SubmissionStatus, string> = {
  rtr_pending: "Under Review",
  rtr_declined: "Not Selected",
  submitted: "Submitted",
  interview: "Interview",
  selected: "Selected",
  rejected: "Not Selected",
  withdrawn: "Not Selected",
};

// ---------- email compose links (the recruiter sends from their own mailbox) ----------
export function gmailComposeUrl(to: string, subject: string, body: string): string {
  const p = new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body });
  return `https://mail.google.com/mail/?${p.toString()}`;
}

export function mailtoUrl(to: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function rateText(n: number | null | undefined): string {
  return n == null ? "—" : formatRate(n).replace("/hr", "");
}

// ---------- signed RTR files (private "rtr" bucket) ----------
const RTR_BUCKET = "rtr";
export const RTR_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
};

export async function storeRtrFile(submissionId: string, bytes: Buffer, mimeType: string): Promise<string> {
  const path = `${submissionId}/${randomUUID()}.${RTR_TYPES[mimeType] ?? "pdf"}`;
  const { error } = await createAdminClient().storage.from(RTR_BUCKET).upload(path, bytes, { contentType: mimeType });
  if (error) throw new Error(`RTR upload failed: ${error.message}`);
  return path;
}

/** Callers must have verified the viewer may see this submission. */
export async function rtrFileUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await createAdminClient().storage.from(RTR_BUCKET).createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}
