"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notify";

/** Candidate accepts or declines a representation request (IP + time recorded in SQL). */
export async function respondRtr(formData: FormData) {
  const user = await requireRole("candidate");
  const id = String(formData.get("submission_id") ?? "");
  if (!z.uuid().safeParse(id).success) return;
  const accept = formData.get("accept") === "1";

  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || null;

  const supabase = await createClient();
  const { data: ok } = await supabase.rpc("respond_rtr", { p_submission: id, p_accept: accept, p_ip: ip });

  if (ok) {
    // Candidates can't read submissions; look up the recruiter server-side to notify them.
    const { data: s } = await createAdminClient()
      .from("submissions")
      .select("recruiter_id, jobs(title)")
      .eq("id", id)
      .maybeSingle<{ recruiter_id: string; jobs: { title: string } | null }>();
    if (s) {
      await notifyUsers([s.recruiter_id], {
        type: accept ? "rtr.accepted" : "rtr.declined",
        title: `${user.fullName} ${accept ? "accepted" : "declined"} the RTR for ${s.jobs?.title ?? "a job"}`,
        body: accept ? "You can now send the submission to the vendor." : undefined,
        link: `/recruiter/submissions/${id}`,
      });
    }
  }
  revalidatePath("/candidate", "layout");
}
