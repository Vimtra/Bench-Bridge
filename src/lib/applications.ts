import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { notifyUsers } from "@/lib/notify";
import { notifyUnclaimedReviewers } from "@/lib/unclaimed-notify";
import { maskJobText, type BoardJob } from "@/lib/job-board";
import type { Candidate } from "@/lib/candidates";

// ---------- profile completeness --------------------------------------------
/** Everything a candidate must fill in before they can apply (the "Willing to relocate" box is optional). */
const REQUIRED: { label: string; ok: (c: Candidate) => boolean }[] = [
  { label: "Resume", ok: (c) => Boolean(c.resume_path) },
  { label: "First name", ok: (c) => Boolean(c.first_name?.trim()) },
  { label: "Last name", ok: (c) => Boolean(c.last_name?.trim()) },
  { label: "Email", ok: (c) => Boolean(c.email?.trim()) },
  { label: "Phone", ok: (c) => (c.phone ?? "").replace(/\D/g, "").length >= 10 },
  { label: "LinkedIn URL", ok: (c) => /linkedin\.com\/in\//i.test(c.linkedin_url ?? "") },
  { label: "Current location", ok: (c) => Boolean(c.location?.trim()) },
  { label: "Visa / work authorization", ok: (c) => Boolean(c.visa) },
  { label: "Employment types", ok: (c) => (c.work_types ?? []).length > 0 },
  { label: "Total experience", ok: (c) => c.experience_years != null },
  { label: "Primary skill / role", ok: (c) => Boolean(c.primary_skill?.trim()) },
  { label: "Skills", ok: (c) => (c.skills ?? []).length > 0 },
  { label: "Expected rate", ok: (c) => c.expected_rate != null },
  { label: "Available from", ok: (c) => Boolean(c.available_from) },
  { label: "Professional summary", ok: (c) => Boolean(c.summary?.trim()) },
];

/** Labels of the fields still missing (empty = profile complete). */
export function profileGaps(c: Candidate): string[] {
  return REQUIRED.filter((r) => !r.ok(c)).map((r) => r.label);
}

// ---------- public (shareable) job page --------------------------------------
export type PublicJob = BoardJob & { status: string };

/**
 * A job as anyone on the internet may see it: candidate-safe columns only, with the end client
 * and vendor names masked out of the text. Uses the secret key because visitors aren't signed in;
 * never select vendor, client, bill rate or contact columns into the result.
 */
export async function getPublicJob(id: string): Promise<PublicJob | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await createAdminClient()
    .from("jobs")
    .select(
      "id, title, description, skills, experience_min, location, work_mode, employment_types, visa_allowed, duration, positions, candidate_pay_rate, created_at, status, end_client, vendor_companies(name)",
    )
    .eq("id", id)
    .maybeSingle<BoardJob & { status: string; end_client: string | null; vendor_companies: { name: string } | null }>();
  if (!data) return null;
  const { end_client, vendor_companies, ...job } = data;
  const vendor = vendor_companies?.name;
  return {
    ...job,
    title: maskJobText(job.title, end_client, vendor),
    description: maskJobText(job.description ?? "", end_client, vendor),
  };
}

// ---------- shared-link ownership ---------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A `ref` value from a shared link, or null if it isn't a well-formed id. */
export const cleanRef = (v: unknown): string | null => (typeof v === "string" && UUID.test(v) ? v : null);

/**
 * A candidate who came in through a recruiter's shared job link becomes that recruiter's
 * candidate — only if nobody owns them yet (owned candidates are never moved) and the
 * referrer is an active bench sales recruiter or manager. Returns true if assigned.
 * Mutates `me.owner_id` so the application notice goes to the new owner.
 */
export async function assignFromSharedLink(me: Candidate, refId: string | null, jobId: string): Promise<boolean> {
  if (!refId || me.owner_id) return false;
  const admin = createAdminClient();
  const [{ data: ref }, { data: job }] = await Promise.all([
    admin.from("profiles").select("id, full_name, role, status").eq("id", refId).maybeSingle(),
    admin.from("jobs").select("title").eq("id", jobId).maybeSingle(), // real title: this goes to staff
  ]);
  const jobTitle = job?.title ?? "a job";
  if (!ref || ref.status !== "active" || !["recruiter", "manager"].includes(ref.role)) return false;

  // First assignment wins: only claim if still unowned.
  const { data: claimed } = await admin
    .from("candidates")
    .update({ owner_id: ref.id, claimed_at: new Date().toISOString() })
    .eq("id", me.id)
    .is("owner_id", null)
    .select("id");
  if (!claimed?.length) return false;
  me.owner_id = ref.id;

  const name = `${me.first_name} ${me.last_name}`.trim() || "A candidate";
  await admin.from("ownership_history").insert({
    candidate_id: me.id,
    from_owner: null,
    to_owner: ref.id,
    changed_by: me.user_id ?? ref.id,
    reason: "shared_link",
  });
  await logActivity(me.user_id ?? ref.id, "candidate.assigned_via_link", "candidate", me.id, { owner_id: ref.id, job: jobTitle });
  await notifyUsers([ref.id], {
    type: "candidate.assigned",
    title: `${name} came in through your shared link`,
    body: `They opened your link for ${jobTitle} and are on your bench now.`,
    link: `/recruiter/candidates/${me.id}`,
  });
  if (me.user_id) {
    await notifyUsers([me.user_id], {
      type: "candidate.claimed",
      title: "A recruiter is reviewing your profile",
      body: `${ref.full_name || "A recruiter"} will be your point of contact for job submissions.`,
      link: "/candidate/applications",
    });
  }
  return true;
}

// ---------- applying ----------------------------------------------------------
export type ApplyResult = "applied" | "already_applied" | "closed" | "incomplete";

/** Apply the signed-in candidate `me` to an open job, notifying the right people. */
export async function applyAsCandidate(userId: string, me: Candidate, jobId: string): Promise<ApplyResult> {
  if (profileGaps(me).length) return "incomplete";
  const supabase = await createClient();
  const { data: job } = await supabase.from("job_board").select("id, title").eq("id", jobId).maybeSingle();
  if (!job) return "closed";

  const { data: app, error } = await supabase
    .from("applications")
    .insert({ candidate_id: me.id, job_id: jobId })
    .select("id")
    .single();
  if (error) return error.code === "23505" ? "already_applied" : "closed";

  // job_board titles are masked for candidates; staff notifications use the real title.
  const { data: real } = await createAdminClient().from("jobs").select("title").eq("id", jobId).maybeSingle();
  if (real?.title) job.title = real.title;

  await logActivity(userId, "application.created", "application", app.id, { job_id: jobId, title: job.title });
  const name = `${me.first_name} ${me.last_name}`.trim();
  if (me.owner_id) {
    await notifyUsers([me.owner_id], {
      type: "application.new",
      title: `${name} applied to ${job.title}`,
      link: "/recruiter/applications",
    });
  } else {
    await notifyUnclaimedReviewers({
      type: "application.unclaimed",
      title: `New application for ${job.title} from an unclaimed candidate`,
      body: [me.primary_skill, me.experience_years ? `${me.experience_years} yrs` : null, me.visa, me.location]
        .filter(Boolean)
        .join(" · "),
    });
  }
  return "applied";
}

/**
 * Where to send a candidate after an apply attempt.
 * `pipeline`: the attempt came from a shared job link (sign-up → profile → apply), so the
 * result page shows the finished 3-step progress.
 */
export function applyRedirect(result: ApplyResult, jobId: string, pipeline = false): string {
  switch (result) {
    case "applied":
      return `/candidate/jobs/${jobId}?applied=1${pipeline ? "&steps=1" : ""}`;
    case "already_applied":
      return `/candidate/jobs/${jobId}?error=applied`;
    case "incomplete":
      return `/candidate/profile?apply=${jobId}`;
    default:
      return `/jobs/${jobId}?error=closed`;
  }
}
