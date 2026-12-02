"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { notifyJobPosted, notifyJobStatus } from "@/lib/job-notify";
import {
  JOB_STATUSES,
  parseList,
  type JobStatus,
} from "@/lib/constants";
import type { FormState } from "@/components/ui";
import { readJobForm } from "@/lib/job-form";

/** Create (no id) or update (id) a job for the vendor's own company. */
export async function saveJob(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("vendor");
  if (!user.vendorCompanyId) return { error: "Your account isn't linked to a company." };

  const parsed = readJobForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const row = {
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
    contact_email: d.contact_email ?? user.email,
  };

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");

  if (id) {
    const { data, error } = await supabase
      .from("jobs")
      .update(row)
      .eq("id", id)
      .eq("vendor_company_id", user.vendorCompanyId)
      .select("id");
    if (error || !data?.length) {
      console.error("job update failed", error?.message);
      return { error: "Could not save the job." };
    }
    await logActivity(user.id, "job.updated", "job", id, { title: d.title });
    revalidatePath("/vendor");
    revalidatePath(`/vendor/jobs/${id}`);
    return { message: "Job saved." };
  }

  const { data, error } = await supabase
    .from("jobs")
    .insert({ ...row, vendor_company_id: user.vendorCompanyId, posted_by: user.id })
    .select("id")
    .single();
  if (error || !data) {
    console.error("job insert failed", error?.message);
    return { error: "Could not post the job." };
  }
  await logActivity(user.id, "job.created", "job", data.id, { title: d.title });
  await notifyJobPosted({ ...row, id: data.id });
  revalidatePath("/vendor");
  redirect(`/vendor/jobs/${data.id}?posted=1`);
}

const statusValues = JOB_STATUSES.map((s) => s.value) as [string, ...string[]];

export async function setJobStatus(formData: FormData) {
  const user = await requireRole("vendor");
  const id = String(formData.get("id") ?? "");
  const status = z.enum(statusValues).safeParse(formData.get("status"));
  if (!id || !status.success || !user.vendorCompanyId) return;

  const supabase = await createClient();
  const { data } = await supabase
    .from("jobs")
    .update({
      status: status.data,
      filled_at: status.data === "filled" ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .eq("vendor_company_id", user.vendorCompanyId)
    .select("id, title");

  if (data?.length) {
    await logActivity(user.id, "job.status_changed", "job", id, { status: status.data });
    await notifyJobStatus(id, data[0].title, status.data as JobStatus);
  }
  revalidatePath("/vendor");
  revalidatePath(`/vendor/jobs/${id}`);
}
