import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { JobStatus, WorkMode } from "@/lib/constants";

export type Job = {
  id: string;
  vendor_company_id: string;
  posted_by: string | null;
  title: string;
  description: string;
  end_client: string | null;
  skills: string[];
  experience_min: number | null;
  location: string | null;
  work_mode: WorkMode;
  employment_types: string[];
  visa_allowed: string[];
  duration: string | null;
  positions: number;
  max_bill_rate: number | null;
  candidate_pay_rate: number | null;
  contact_email: string | null;
  status: JobStatus;
  filled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type JobCounts = { submitted: number; interviewing: number; selected: number };
export const ZERO_COUNTS: JobCounts = { submitted: 0, interviewing: 0, selected: 0 };

/** Submission counts per job the caller may see (RLS-equivalent filtering is inside the SQL function). */
export async function getJobCounts(): Promise<Map<string, JobCounts>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("job_submission_counts");
  if (error) console.error("job_submission_counts failed", error.message);
  const map = new Map<string, JobCounts>();
  for (const row of (data ?? []) as {
    job_id: string;
    submitted: number;
    interviewing: number;
    selected: number;
  }[]) {
    map.set(row.job_id, {
      submitted: Number(row.submitted),
      interviewing: Number(row.interviewing),
      selected: Number(row.selected),
    });
  }
  return map;
}
