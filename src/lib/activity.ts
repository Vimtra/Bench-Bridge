import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Append an entry to the activity log as the signed-in user. Never throws. */
export async function logActivity(
  actorId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
) {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("activity_log").insert({
      actor_id: actorId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
    });
    if (error) console.error("activity log failed", action, error.message);
  } catch (e) {
    console.error("activity log failed", action, e);
  }
}
