"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import type { FormState } from "@/components/ui";
import { readJobForm } from "@/lib/job-form";
import { parseList, type JobStatus } from "@/lib/constants";
import { notifyJobStatus } from "@/lib/job-notify";

const schema = z.object({
  id: z.uuid(),
  candidate_pay_rate: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number({ error: "Must be a number." }).min(0, "Can't be negative.").max(10000).nullable(),
  ),
});

/** Admin sets the candidate-facing pay rate. Vendors can't write this column, so the secret key is used. */
export async function setCandidatePayRate(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireRole("admin");
  const parsed = schema.safeParse({ id: formData.get("id"), candidate_pay_rate: formData.get("candidate_pay_rate") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, candidate_pay_rate } = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin.from("jobs").update({ candidate_pay_rate }).eq("id", id).select("id");
  if (error || !data?.length) {
    console.error("setCandidatePayRate failed", error?.message);
    return { error: "Could not save." };
  }
  await logActivity(me.id, "job.pay_rate_set", "job", id, { candidate_pay_rate });
  revalidatePath("/admin/jobs");
  revalidatePath("/recruiter/jobs");
  return { message: "Saved" };
}

/** Admin edits any job's details (vendors' RLS doesn't cover admins, so the secret key is used). */
export async function adminSaveJob(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireRole("admin");
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { error: "Missing job." };
  const parsed = readJobForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("jobs")
    .update({
      title: d.title,
      description: d.description,
      end_client: d.end_client ?? null,
      skills: parseList(d.skills),
      experience_min: d.experience_min ?? null,
      location: d.location ?? null,
      work_mode: d.work_mode,
      employment_types: d.employment_types,
      visa_allowed: d.visa_allowed,
      duration: d.duration ?? null,
      positions: d.positions,
      max_bill_rate: d.max_bill_rate ?? null,
      contact_email: d.contact_email ?? null,
    })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) {
    console.error("adminSaveJob failed", error?.message);
    return { error: "Could not save the job." };
  }
  await logActivity(me.id, "job.updated", "job", id, { title: d.title, by: "admin" });
  revalidatePath("/admin/jobs");
  revalidatePath(`/admin/jobs/${id}`);
  return { message: "Job saved." };
}

const statusSchema = z.object({ id: z.uuid(), status: z.enum(["open", "on_hold", "filled", "closed"]) });

/** Admin changes any job's status. Recruiters are notified like for vendor changes. */
export async function adminSetJobStatus(formData: FormData) {
  const me = await requireRole("admin");
  const parsed = statusSchema.safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!parsed.success) return;
  const { id, status } = parsed.data;
  const admin = createAdminClient();
  const { data } = await admin.from("jobs").update({ status }).eq("id", id).neq("status", status).select("id, title");
  if (data?.length) {
    await logActivity(me.id, "job.status_changed", "job", id, { status, by: "admin" });
    await notifyJobStatus(id, data[0].title, status as JobStatus);
  }
  revalidatePath("/admin/jobs");
  revalidatePath(`/admin/jobs/${id}`);
}
