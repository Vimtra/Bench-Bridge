import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyRole, notifyUsers } from "@/lib/notify";
import { matchScore, type MatchJob } from "@/lib/match";
import { JOB_STATUS_LABEL, type JobStatus } from "@/lib/constants";
import { maskJobText } from "@/lib/job-board";

/** Candidates with an account whose match score is at least this get a "new job" notification. */
export const NEW_JOB_MATCH_THRESHOLD = 60;

/**
 * New job posted → all recruiters + matching candidates (SPEC §4).
 * Candidates get a masked title (end client / vendor names replaced) and no vendor, client or rate. Never throws.
 */
export async function notifyJobPosted(job: MatchJob & { id: string; title: string }): Promise<void> {
  await notifyRole("recruiter", {
    type: "job.posted",
    title: `New job: ${job.title}`,
    body: job.skills.length ? `Skills: ${job.skills.join(", ")}` : undefined,
    link: `/recruiter/jobs/${job.id}`,
  });
  try {
    const admin = createAdminClient();
    // Candidates must never see the end client or vendor, even if a vendor typed them into the title.
    const { data: names } = await admin
      .from("jobs")
      .select("end_client, vendor_companies(name)")
      .eq("id", job.id)
      .maybeSingle<{ end_client: string | null; vendor_companies: { name: string } | null }>();
    if (!names) return; // can't mask safely → don't send
    const maskedTitle = maskJobText(job.title, names.end_client, names.vendor_companies?.name);

    const { data } = await admin
      .from("candidates")
      .select("user_id, skills, primary_skill, visa, work_types, location, willing_to_relocate, experience_years")
      .not("user_id", "is", null)
      .limit(5000);
    const userIds = (data ?? [])
      .filter((c) => matchScore(c, job) >= NEW_JOB_MATCH_THRESHOLD)
      .map((c) => c.user_id as string);
    await notifyUsers(userIds, {
      type: "job.matching",
      title: `A new job matches your profile: ${maskedTitle}`,
      link: `/candidate/jobs/${job.id}`,
    });
  } catch (e) {
    console.error("notifyJobPosted (candidates) failed", e);
  }
}

/** Job status changed → all recruiters. */
export async function notifyJobStatus(jobId: string, title: string, status: JobStatus): Promise<void> {
  await notifyRole("recruiter", {
    type: "job.status_changed",
    title: `Job ${JOB_STATUS_LABEL[status]}: ${title}`,
    link: `/recruiter/jobs/${jobId}`,
  });
}
