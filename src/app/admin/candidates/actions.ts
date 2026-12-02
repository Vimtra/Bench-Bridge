"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { notifyUsers } from "@/lib/notify";
import type { FormState } from "@/components/ui";

const schema = z.object({
  candidate_id: z.uuid(),
  new_owner: z.preprocess((v) => (v === "" || v === "release" ? null : v), z.uuid().nullable()),
  reason: z.string().trim().max(500).optional(),
});

/**
 * Admin reassigns or releases a candidate. assign_candidate() (migration 0003) checks the admin role
 * and writes ownership_history + activity_log. Uses the admin's own session so the actor is recorded.
 */
export async function reassignCandidate(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = schema.safeParse({
    candidate_id: formData.get("candidate_id"),
    new_owner: formData.get("new_owner"),
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { candidate_id, new_owner, reason } = parsed.data;

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("candidates")
    .select("owner_id, first_name, last_name")
    .eq("id", candidate_id)
    .maybeSingle();
  if (!before) return { error: "Candidate not found." };
  if (before.owner_id === new_owner) return { error: "That is already the owner." };

  const { error } = await supabase.rpc("assign_candidate", {
    p_candidate: candidate_id,
    p_new_owner: new_owner,
    p_reason: reason ?? null,
  });
  if (error) {
    console.error("assign_candidate failed", error.message);
    return { error: error.message.includes("active recruiter") ? "Pick an active recruiter." : "Could not change the owner." };
  }

  const name = `${before.first_name} ${before.last_name}`.trim() || "A candidate";
  if (before.owner_id)
    await notifyUsers([before.owner_id], {
      type: "candidate.reassigned_away",
      title: `${name} was ${new_owner ? "reassigned to another recruiter" : "released from your bench"}`,
      body: reason,
      link: "/recruiter/candidates",
    });
  if (new_owner)
    await notifyUsers([new_owner], {
      type: "candidate.reassigned_to_you",
      title: `${name} was assigned to you`,
      body: reason,
      link: `/recruiter/candidates/${candidate_id}`,
    });

  revalidatePath(`/admin/candidates/${candidate_id}`);
  revalidatePath("/admin/candidates");
  return { message: new_owner ? "Owner changed." : "Candidate released to the unclaimed queue." };
}
