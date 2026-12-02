import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmails } from "@/lib/email";
import { siteUrl } from "@/lib/env";

export type Notification = {
  /** machine-readable, e.g. "application.new", "job.posted", "rtr.requested" */
  type: string;
  title: string;
  body?: string;
  /** app path, e.g. "/recruiter/applications" */
  link?: string;
};

/**
 * In-app notification + email (test inbox) for each user.
 * Uses the secret key (notifications can't be inserted by users), so only call it from server code
 * AFTER the caller's own role/ownership checks. Blocked users are skipped. Never throws.
 */
export async function notifyUsers(userIds: string[], n: Notification): Promise<void> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  try {
    const admin = createAdminClient();
    const { data: users, error } = await admin
      .from("profiles")
      .select("id, email")
      .in("id", ids)
      .eq("status", "active");
    if (error) throw error;
    if (!users?.length) return;

    const { error: insErr } = await admin.from("notifications").insert(
      users.map((u) => ({ user_id: u.id, type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null })),
    );
    if (insErr) console.error("notification insert failed", n.type, insErr.message);

    const url = n.link ? `${siteUrl()}${n.link}` : siteUrl();
    await sendEmails(
      users.map((u) => ({
        to: u.email,
        userId: u.id,
        subject: n.title,
        body: `${n.body ? n.body + "\n\n" : ""}Open BenchBridge: ${url}`,
      })),
    );
  } catch (e) {
    console.error("notifyUsers failed", n.type, e);
  }
}

/** Notify every active user with this role (e.g. all recruiters). Never throws. */
export async function notifyRole(role: "recruiter" | "manager" | "admin", n: Notification): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("profiles").select("id")
      // "recruiter" means everyone doing recruiter work, managers included.
      .in("role", role === "recruiter" ? ["recruiter", "manager"] : [role])
      .eq("status", "active");
    if (error) throw error;
    await notifyUsers((data ?? []).map((p) => p.id), n);
  } catch (e) {
    console.error("notifyRole failed", role, n.type, e);
  }
}
