import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUsers, type Notification } from "@/lib/notify";

/**
 * Something new in the unclaimed queue → tell the people who can assign it:
 * bench sales managers, or the admins if there are no active managers. Never throws.
 */
export async function notifyUnclaimedReviewers(n: Omit<Notification, "link">): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: managers } = await admin.from("profiles").select("id").eq("role", "manager").eq("status", "active");
    if (managers?.length) {
      await notifyUsers(managers.map((m) => m.id), { ...n, link: "/recruiter/unclaimed" });
      return;
    }
    const { data: admins } = await admin.from("profiles").select("id").eq("role", "admin").eq("status", "active");
    await notifyUsers((admins ?? []).map((a) => a.id), { ...n, link: "/admin/unclaimed" });
  } catch (e) {
    console.error("notifyUnclaimedReviewers failed", e);
  }
}
