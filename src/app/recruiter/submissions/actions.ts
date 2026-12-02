"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { notifyUsers } from "@/lib/notify";
import { sendEmails } from "@/lib/email";
import { notifyJobStatus } from "@/lib/job-notify";
import { getSettings, renderTemplate } from "@/lib/settings";
import { siteUrl } from "@/lib/env";
import { formatRate } from "@/lib/constants";
import { CANDIDATE_STATUS, RTR_TYPES, rateText, storeRtrFile, type Submission, type SubmissionStatus } from "@/lib/submissions";
import type { Candidate } from "@/lib/candidates";
import type { FormState } from "@/components/ui";

const uuid = z.uuid();
const rate = (label: string) =>
  z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number({ error: `${label} is required.` }).positive(`${label} must be more than 0.`).max(10000),
  );

type Ctx = {
  user: CurrentUser;
  supabase: Awaited<ReturnType<typeof createClient>>;
  sub: Submission;
  candidate: Pick<Candidate, "id" | "user_id" | "first_name" | "last_name" | "email">;
  job: { id: string; title: string; status: string };
};

/** Load a submission the current recruiter owns (RLS) with its candidate and job. */
async function loadOwn(id: string): Promise<Ctx | null> {
  const user = await requireRole("recruiter");
  if (!uuid.safeParse(id).success) return null;
  const supabase = await createClient();
  const { data: sub } = await supabase.from("submissions").select("*").eq("id", id).maybeSingle<Submission>();
  if (!sub) return null;
  const [{ data: candidate }, { data: job }] = await Promise.all([
    supabase.from("candidates").select("id, user_id, first_name, last_name, email").eq("id", sub.candidate_id).maybeSingle(),
    supabase.from("jobs").select("id, title, status").eq("id", sub.job_id).maybeSingle(),
  ]);
  if (!candidate || !job) return null; // candidate was reassigned away from me
  return { user, supabase, sub, candidate, job };
}

function refresh(id: string, candidateId?: string) {
  revalidatePath(`/recruiter/submissions/${id}`);
  revalidatePath("/recruiter/submissions");
  if (candidateId) revalidatePath(`/recruiter/candidates/${candidateId}`);
}

/** Ask the candidate to approve representation (in-app + email, or email only without a login). */
async function requestRtr(ctx: Pick<Ctx, "user" | "candidate" | "job">, payRate: number | null) {
  const settings = await getSettings();
  const name = `${ctx.candidate.first_name} ${ctx.candidate.last_name}`.trim();
  const hasLogin = Boolean(ctx.candidate.user_id);
  const body = renderTemplate(settings.rtr_email_template, {
    company: settings.company_name,
    candidate_name: name,
    job_title: ctx.job.title,
    pay_rate: rateText(payRate),
    recruiter_name: ctx.user.fullName,
    link: hasLogin
      ? `${siteUrl()}/candidate/applications`
      : "Reply to this email to confirm (your recruiter will record your approval).",
  });
  if (hasLogin) {
    await notifyUsers([ctx.candidate.user_id!], {
      type: "rtr.requested",
      title: `Please approve representation for ${ctx.job.title}`,
      body,
      link: "/candidate/applications",
    });
  } else if (ctx.candidate.email) {
    await sendEmails([
      { to: ctx.candidate.email, subject: `Right to represent: ${ctx.job.title}`, body },
    ]);
  }
}

// ---------------------------------------------------------------------------
export async function createSubmission(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("recruiter");
  const parsed = z
    .object({
      candidate_id: uuid,
      job_id: uuid,
      application_id: z.preprocess((v) => (v ? v : null), uuid.nullable()),
      pay_rate: rate("Pay rate"),
      bill_rate: rate("Bill rate"),
      dup_override_reason: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(500).nullable()),
    })
    .safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.bill_rate < d.pay_rate) return { error: "Bill rate is lower than the pay rate (negative margin)." };

  const supabase = await createClient();
  const [{ data: candidate }, { data: job }] = await Promise.all([
    supabase.from("candidates").select("id, user_id, first_name, last_name, email, resume_path").eq("id", d.candidate_id).maybeSingle(),
    supabase.from("jobs").select("id, title, status, max_bill_rate").eq("id", d.job_id).maybeSingle(),
  ]);
  if (!candidate) return { error: "You don't own this candidate." };
  if (!job || job.status !== "open") return { error: "This job is not open." };
  if (!candidate.resume_path) return { error: "Upload the candidate's resume before submitting." };

  const settings = await getSettings();
  const { data: conflicts } = await supabase.rpc("client_conflicts", {
    p_candidate: d.candidate_id,
    p_job: d.job_id,
    p_days: settings.duplicate_client_window_days,
  });
  if (conflicts?.length && !d.dup_override_reason) {
    return { error: "This candidate was recently submitted to the same end client. Enter a reason to override." };
  }

  const { data: created, error } = await supabase
    .from("submissions")
    .insert({
      candidate_id: d.candidate_id,
      job_id: d.job_id,
      recruiter_id: user.id,
      application_id: d.application_id,
      pay_rate: d.pay_rate,
      bill_rate: d.bill_rate,
      dup_override_reason: conflicts?.length ? d.dup_override_reason : null,
    })
    .select("id")
    .single();
  if (error || !created) {
    if (error?.code === "23505") return { error: "This candidate is already submitted to this job." };
    console.error("createSubmission", error?.message);
    return { error: "Could not create the submission." };
  }

  await logActivity(user.id, "submission.created", "submission", created.id, {
    candidate_id: d.candidate_id,
    job_id: d.job_id,
    pay_rate: d.pay_rate,
    bill_rate: d.bill_rate,
    override: conflicts?.length ? d.dup_override_reason : undefined,
  });
  await requestRtr({ user, candidate, job }, d.pay_rate);
  revalidatePath("/recruiter", "layout");
  redirect(`/recruiter/submissions/${created.id}?created=1`);
}

export async function resendRtr(formData: FormData) {
  const ctx = await loadOwn(String(formData.get("submission_id") ?? ""));
  if (!ctx || ctx.sub.status !== "rtr_pending" || ctx.sub.rtr_status !== "pending") return;
  await requestRtr(ctx, ctx.sub.pay_rate);
  await logActivity(ctx.user.id, "rtr.resent", "submission", ctx.sub.id);
  redirect(`/recruiter/submissions/${ctx.sub.id}?resent=1`);
}

export async function uploadRtr(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await loadOwn(String(formData.get("submission_id") ?? ""));
  if (!ctx) return { error: "Submission not found." };
  if (ctx.sub.rtr_status !== "pending" || ctx.sub.status !== "rtr_pending")
    return { error: "This submission's RTR is already settled." };

  const file = formData.get("rtr");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the signed RTR file." };
  if (file.size > 4 * 1024 * 1024) return { error: "File must be 4 MB or smaller." };
  if (!RTR_TYPES[file.type]) return { error: "Upload a PDF, PNG or JPG." };

  const path = await storeRtrFile(ctx.sub.id, Buffer.from(await file.arrayBuffer()), file.type).catch((e) => {
    console.error(e);
    return null;
  });
  if (!path) return { error: "Upload failed. Please try again." };

  const { error } = await ctx.supabase
    .from("submissions")
    .update({ rtr_file_path: path, rtr_status: "uploaded" })
    .eq("id", ctx.sub.id);
  if (error) return { error: "Could not record the RTR." };
  await logActivity(ctx.user.id, "rtr.uploaded", "submission", ctx.sub.id);
  refresh(ctx.sub.id, ctx.candidate.id);
  return { message: "Signed RTR saved. You can now send the candidate to the vendor." };
}

/** Recruiter confirms the Gmail draft was sent → Submitted. */
export async function markSent(formData: FormData) {
  const ctx = await loadOwn(String(formData.get("submission_id") ?? ""));
  if (!ctx || ctx.sub.status !== "rtr_pending") return;
  const { error } = await ctx.supabase.from("submissions").update({ status: "submitted" }).eq("id", ctx.sub.id);
  if (error) redirect(`/recruiter/submissions/${ctx.sub.id}?error=rtr`);

  // The candidate's application (if any) is now converted.
  const appQuery = ctx.supabase.from("applications").update({ status: "converted" });
  await (ctx.sub.application_id
    ? appQuery.eq("id", ctx.sub.application_id)
    : appQuery.eq("candidate_id", ctx.candidate.id).eq("job_id", ctx.job.id));

  await logActivity(ctx.user.id, "submission.sent", "submission", ctx.sub.id, { job_id: ctx.job.id });
  await notifyCandidateStatus(ctx, "submitted");
  refresh(ctx.sub.id, ctx.candidate.id);
  revalidatePath("/recruiter/applications");
}

async function notifyCandidateStatus(ctx: Ctx, status: SubmissionStatus, extra?: string) {
  if (!ctx.candidate.user_id) return;
  await notifyUsers([ctx.candidate.user_id], {
    type: "submission.status",
    title: `${ctx.job.title}: ${CANDIDATE_STATUS[status]}`,
    body: extra,
    link: "/candidate/applications",
  });
}

export async function setSubmissionStatus(formData: FormData) {
  const ctx = await loadOwn(String(formData.get("submission_id") ?? ""));
  const status = z.enum(["submitted", "interview", "selected", "rejected", "withdrawn"]).safeParse(formData.get("status"));
  if (!ctx || !status.success || status.data === ctx.sub.status) return;
  if (ctx.sub.status === "rtr_pending" && status.data !== "withdrawn") return; // must send first

  const { error } = await ctx.supabase.from("submissions").update({ status: status.data }).eq("id", ctx.sub.id);
  if (error) {
    console.error("setSubmissionStatus", error.message);
    redirect(`/recruiter/submissions/${ctx.sub.id}?error=status`);
  }
  await logActivity(ctx.user.id, "submission.status_changed", "submission", ctx.sub.id, {
    from: ctx.sub.status,
    to: status.data,
  });

  if (status.data === "selected") {
    // Placement record with the submission's rates (editable on the page).
    await ctx.supabase
      .from("placements")
      .upsert(
        { submission_id: ctx.sub.id, pay_rate: ctx.sub.pay_rate, bill_rate: ctx.sub.bill_rate },
        { onConflict: "submission_id", ignoreDuplicates: true },
      );
    // The DB auto-fills the job when enough candidates are selected.
    const { data: job } = await ctx.supabase.from("jobs").select("status").eq("id", ctx.job.id).maybeSingle();
    if (job?.status === "filled" && ctx.job.status !== "filled") {
      await notifyJobStatus(ctx.job.id, ctx.job.title, "filled");
    }
  }
  if (status.data !== "withdrawn" || ctx.sub.status !== "rtr_pending") {
    await notifyCandidateStatus(ctx, status.data);
  }
  refresh(ctx.sub.id, ctx.candidate.id);
}

// ---------- interviews ----------
export async function addInterview(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await loadOwn(String(formData.get("submission_id") ?? ""));
  if (!ctx) return { error: "Submission not found." };
  if (!["submitted", "interview"].includes(ctx.sub.status)) return { error: "Send the candidate to the vendor first." };

  const parsed = z
    .object({
      round: z.coerce.number().int().min(1).max(20),
      scheduled_at: z.string().min(1, "Pick a date and time."),
      tz_offset: z.coerce.number().int().min(-900).max(900).default(0),
      mode: z.string().trim().max(100).optional(),
      interviewer: z.string().trim().max(200).optional(),
    })
    .safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  // datetime-local has no zone; the browser sends its offset (minutes, as getTimezoneOffset()).
  const local = new Date(`${d.scheduled_at}:00Z`);
  if (Number.isNaN(local.getTime())) return { error: "Invalid date." };
  const when = new Date(local.getTime() + d.tz_offset * 60_000);

  const { error } = await ctx.supabase.from("interviews").insert({
    submission_id: ctx.sub.id,
    round: d.round,
    scheduled_at: when.toISOString(),
    mode: d.mode || null,
    interviewer: d.interviewer || null,
    created_by: ctx.user.id,
  });
  if (error) return { error: "Could not save the interview." };
  if (ctx.sub.status === "submitted") {
    await ctx.supabase.from("submissions").update({ status: "interview" }).eq("id", ctx.sub.id);
  }
  await logActivity(ctx.user.id, "interview.scheduled", "submission", ctx.sub.id, { round: d.round, at: when.toISOString() });

  const recipients = [ctx.user.id, ...(ctx.candidate.user_id ? [ctx.candidate.user_id] : [])];
  await notifyUsers(recipients, {
    type: "interview.scheduled",
    title: `Interview (round ${d.round}) for ${ctx.job.title}`,
    body: `${when.toUTCString()}${d.mode ? ` · ${d.mode}` : ""}`,
    link: ctx.candidate.user_id ? "/candidate/applications" : `/recruiter/submissions/${ctx.sub.id}`,
  });
  refresh(ctx.sub.id, ctx.candidate.id);
  return { message: "Interview scheduled." };
}

export async function updateInterview(formData: FormData) {
  const ctx = await loadOwn(String(formData.get("submission_id") ?? ""));
  const id = String(formData.get("interview_id") ?? "");
  const result = z.enum(["pending", "passed", "failed", "no_show", "cancelled"]).safeParse(formData.get("result"));
  if (!ctx || !uuid.safeParse(id).success || !result.success) return;
  const feedback = String(formData.get("feedback") ?? "").trim().slice(0, 5000) || null;
  await ctx.supabase
    .from("interviews")
    .update({ result: result.data, feedback })
    .eq("id", id)
    .eq("submission_id", ctx.sub.id);
  await logActivity(ctx.user.id, "interview.updated", "submission", ctx.sub.id, { result: result.data });
  refresh(ctx.sub.id);
}

// ---------- placement ----------
export async function savePlacement(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await loadOwn(String(formData.get("submission_id") ?? ""));
  if (!ctx) return { error: "Submission not found." };
  if (ctx.sub.status !== "selected") return { error: "Mark the candidate Selected first." };
  const parsed = z
    .object({
      start_date: z.preprocess((v) => (v ? v : null), z.iso.date().nullable()),
      end_date: z.preprocess((v) => (v ? v : null), z.iso.date().nullable()),
      pay_rate: rate("Pay rate"),
      bill_rate: rate("Bill rate"),
    })
    .safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.start_date && d.end_date && d.end_date < d.start_date) return { error: "End date is before start date." };

  const { error } = await ctx.supabase.from("placements").upsert({ submission_id: ctx.sub.id, ...d }, { onConflict: "submission_id" });
  if (error) return { error: "Could not save the placement." };
  await logActivity(ctx.user.id, "placement.saved", "submission", ctx.sub.id, {
    start: d.start_date,
    margin: formatRate(d.bill_rate - d.pay_rate),
  });
  refresh(ctx.sub.id);
  return { message: "Placement saved." };
}
