import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notify";
import type { Role } from "@/lib/roles";

/** Where a note's entity lives for each staff role. */
export function entityLink(role: Role, type: string, id: string): string {
  const base = role === "admin" ? "/admin" : "/recruiter";
  if (type === "candidate") return `${base}/candidates/${id}`;
  if (type === "submission") return `${base}/submissions/${id}`;
  return `${base}/jobs/${id}`;
}

/**
 * Turn this user's due reminders into notifications (once each). Called on page loads by staff,
 * so no cron is needed. Secret key: notified_at is server-managed. Never throws.
 */
export async function fireDueReminders(userId: string, role: Role): Promise<void> {
  if (role !== "recruiter" && role !== "manager" && role !== "admin") return;
  try {
    const admin = createAdminClient();
    const { data: due } = await admin
      .from("notes")
      .select("id, body, entity_type, entity_id")
      .eq("author_id", userId)
      .eq("done", false)
      .is("notified_at", null)
      .lte("remind_at", new Date().toISOString())
      .limit(20);
    if (!due?.length) return;
    // claim them first so parallel requests don't double-notify
    const { data: claimed } = await admin
      .from("notes")
      .update({ notified_at: new Date().toISOString() })
      .in("id", due.map((n) => n.id))
      .is("notified_at", null)
      .select("id");
    const ids = new Set((claimed ?? []).map((c) => c.id));
    for (const n of due.filter((d) => ids.has(d.id))) {
      await notifyUsers([userId], {
        type: "reminder.due",
        title: "Reminder due",
        body: n.body.slice(0, 300),
        link: entityLink(role, n.entity_type, n.entity_id),
      });
    }
  } catch (e) {
    console.error("fireDueReminders failed", e);
  }
}
