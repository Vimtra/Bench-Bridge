"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import {
  attachPendingResume,
  contactDuplicateMessage,
  duplicateMessage,
  nameDuplicateMessage,
  readCandidateForm,
  type Candidate,
} from "@/lib/candidates";
import type { FormState } from "@/components/ui";

const uuid = z.uuid();

/** Add a candidate to my bench (with duplicate check). */
export async function addCandidate(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("recruiter");
  const parsed = readCandidateForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const d = parsed.data;
  if (!d.email) return { error: "Email is required." };

  const contactDup = await contactDuplicateMessage(d);
  if (contactDup) return { error: contactDup };
  if (formData.get("confirm_different_person") !== "on") {
    const nameDup = await nameDuplicateMessage(d.first_name, d.last_name, user.id);
    if (nameDup)
      return { error: `${nameDup} If this is a different person, tick "This is a different person" and save again.`, confirm: true };
  }

  const supabase = await createClient();
  const { data: created, error } = await supabase
    .from("candidates")
    .insert({ ...d, owner_id: user.id, source: "recruiter", claimed_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error || !created) return { error: duplicateMessage(error) ?? "Could not add the candidate." };

  const pendingPath = String(formData.get("pending_resume_path") ?? "");
  if (pendingPath) {
    const finalPath = await attachPendingResume(user.id, pendingPath, created.id, null);
    if (finalPath) await supabase.from("candidates").update({ resume_path: finalPath }).eq("id", created.id);
  }

  // ownership_history is server-written only.
  await createAdminClient().from("ownership_history").insert({
    candidate_id: created.id,
    from_owner: null,
    to_owner: user.id,
    changed_by: user.id,
    reason: "added",
  });
  await logActivity(user.id, "candidate.added", "candidate", created.id, { name: `${d.first_name} ${d.last_name}` });
  revalidatePath("/recruiter", "layout");
  redirect(`/recruiter/candidates/${created.id}?added=1`);
}

/** Edit a candidate I own. Email is editable only when the candidate has no login. */
export async function updateCandidate(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("recruiter");
  const id = String(formData.get("candidate_id") ?? "");
  const supabase = await createClient();
  const { data: c } = await supabase.from("candidates").select("*").eq("id", id).maybeSingle<Candidate>();
  if (!c || c.owner_id !== user.id) return { error: "You don't own this candidate." };

  const parsed = readCandidateForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const { email, ...rest } = parsed.data;
  if (!c.user_id && !email) return { error: "Email is required." };
  const update: Record<string, unknown> = c.user_id ? rest : { ...rest, email };

  const pendingPath = String(formData.get("pending_resume_path") ?? "");
  if (pendingPath) {
    const finalPath = await attachPendingResume(user.id, pendingPath, c.id, c.resume_path);
    if (!finalPath) return { error: "The uploaded resume couldn't be saved. Please upload it again." };
    update.resume_path = finalPath;
  }

  const { error } = await supabase.from("candidates").update(update).eq("id", id);
  if (error) return { error: duplicateMessage(error) ?? "Could not save the candidate." };
  await logActivity(user.id, "candidate.updated", "candidate", id);
  revalidatePath(`/recruiter/candidates/${id}`);
  return { message: "Saved." };
}

/** Mark an application (of a candidate I own) reviewed or declined. */
export async function setApplicationStatus(formData: FormData) {
  const user = await requireRole("recruiter");
  const id = String(formData.get("application_id") ?? "");
  const status = z.enum(["reviewed", "declined", "applied"]).safeParse(formData.get("status"));
  if (!uuid.safeParse(id).success || !status.success) return;

  const supabase = await createClient();
  const { data } = await supabase
    .from("applications")
    .update({ status: status.data })
    .eq("id", id)
    .select("id, candidate_id, job_id")
    .maybeSingle();
  if (data) {
    await logActivity(user.id, `application.${status.data}`, "application", id, { job_id: data.job_id });
  }
  revalidatePath("/recruiter/applications");
  revalidatePath(`/recruiter/candidates/${data?.candidate_id ?? ""}`);
}
