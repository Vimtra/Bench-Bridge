"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notify";

/**
 * Manager (or admin) hands an unclaimed candidate to someone: themselves ("self")
 * or any active recruiter/manager. First assignment wins (atomic in SQL).
 */
export async function assignUnclaimed(formData: FormData) {
  const user = await requireRole("manager", "admin");
  const back = user.role === "admin" ? "/admin/unclaimed" : "/recruiter/unclaimed";
  const candidateId = String(formData.get("candidate_id") ?? "");
  const rawOwner = String(formData.get("owner_id") ?? "");
  const ownerId = rawOwner === "self" ? user.id : rawOwner;
  if (!z.uuid().safeParse(candidateId).success || !z.uuid().safeParse(ownerId).success) {
    redirect(`${back}?error=pick`);
  }

  const supabase = await createClient();
  const { data: ok, error } = await supabase.rpc("assign_unclaimed", { p_candidate: candidateId, p_owner: ownerId });
  if (error) {
    console.error("assign_unclaimed", error.message);
    redirect(`${back}?error=invalid`);
  }
  if (!ok) redirect(`${back}?error=taken`);

  // Trusted follow-ups (the actor may not own the candidate, e.g. a manager assigning to a recruiter).
  const admin = createAdminClient();
  await admin.from("applications").update({ status: "reviewed" }).eq("candidate_id", candidateId).eq("status", "applied");
  const [{ data: cand }, { data: owner }] = await Promise.all([
    admin.from("candidates").select("user_id, first_name, last_name").eq("id", candidateId).single(),
    admin.from("profiles").select("full_name").eq("id", ownerId).single(),
  ]);
  const ownerName = owner?.full_name || "a recruiter";

  if (ownerId !== user.id) {
    await notifyUsers([ownerId], {
      type: "candidate.assigned",
      title: `${user.fullName} assigned you a candidate: ${cand ? `${cand.first_name} ${cand.last_name}`.trim() : ""}`,
      body: "They're on your bench now. Review the profile and start submitting.",
      link: `/recruiter/candidates/${candidateId}`,
    });
  }
  if (cand?.user_id) {
    await notifyUsers([cand.user_id], {
      type: "candidate.claimed",
      title: "A recruiter is reviewing your profile",
      body: `${ownerName} will be your point of contact for job submissions.`,
      link: "/candidate/applications",
    });
  }

  revalidatePath("/recruiter", "layout");
  revalidatePath("/admin", "layout");
  if (ownerId === user.id) redirect(`/recruiter/candidates/${candidateId}?claimed=1`);
  redirect(`${back}?assigned=${encodeURIComponent(ownerName)}`);
}
