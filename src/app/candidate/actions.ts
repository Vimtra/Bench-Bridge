"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { notifyUsers } from "@/lib/notify";
import { applyAsCandidate, applyRedirect, profileGaps } from "@/lib/applications";
import { attachPendingResume, duplicateMessage, readCandidateForm, type Candidate } from "@/lib/candidates";
import type { FormState } from "@/components/ui";
import { clearPendingApply, getPendingApply } from "@/lib/pending-apply";

async function myCandidate() {
  const supabase = await createClient();
  const { data } = await supabase.from("candidates").select("*").maybeSingle<Candidate>();
  return { supabase, me: data };
}

export async function saveMyProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("candidate");
  const { supabase, me } = await myCandidate();
  if (!me) return { error: "Your candidate profile wasn't found. Please contact support." };

  const parsed = readCandidateForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  // Login email stays as-is for self-registered candidates.
  const { email: _ignored, ...fields } = parsed.data;
  void _ignored;

  const update: Record<string, unknown> = { ...fields };
  const pendingPath = String(formData.get("pending_resume_path") ?? "");
  if (pendingPath) {
    const finalPath = await attachPendingResume(user.id, pendingPath, me.id, me.resume_path);
    if (!finalPath) return { error: "The uploaded resume couldn't be saved. Please upload it again." };
    update.resume_path = finalPath;
  }

  const { error } = await supabase.from("candidates").update(update).eq("id", me.id);
  if (error) return { error: duplicateMessage(error) ?? "Could not save your profile." };

  await logActivity(user.id, "candidate.profile_updated", "candidate", me.id, {
    resume: Boolean(update.resume_path),
  });
  if (update.resume_path && me.owner_id) {
    await notifyUsers([me.owner_id], {
      type: "candidate.resume_updated",
      title: `${fields.first_name} ${fields.last_name} uploaded a new resume`,
      link: `/recruiter/candidates/${me.id}`,
    });
  }
  revalidatePath("/candidate", "layout");

  // Came here to apply (shared job link or Apply now)? Apply as soon as the profile is complete.
  const applyJob = String(formData.get("apply_job") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(applyJob)) {
    const { me: saved } = await myCandidate();
    const gaps = saved ? profileGaps(saved) : ["Profile"];
    if (gaps.length) return { error: `Saved. To apply, please also fill in: ${gaps.join(", ")}.` };
    const pipeline = (await getPendingApply())?.jobId === applyJob; // came from a shared job link
    const result = await applyAsCandidate(user.id, saved!, applyJob);
    if (pipeline) await clearPendingApply(applyJob);
    redirect(applyRedirect(result, applyJob, pipeline));
  }
  return { message: "Profile saved." };
}

export async function applyToJob(formData: FormData) {
  const user = await requireRole("candidate");
  const jobId = String(formData.get("job_id") ?? "");
  const { me } = await myCandidate();
  if (!me || !jobId) redirect("/candidate/jobs");

  const result = await applyAsCandidate(user.id, me, jobId);
  if (result === "applied") revalidatePath("/candidate", "layout");
  if (result !== "incomplete") await clearPendingApply(jobId); // only if it was the pending one
  redirect(result === "closed" ? "/candidate/jobs?error=closed" : applyRedirect(result, jobId));
}
