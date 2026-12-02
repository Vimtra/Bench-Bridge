import Link from "next/link";
import { isRecruiterLike } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { entityLink } from "@/lib/reminders";
import { nowMs } from "@/lib/time";

/** The signed-in staff member's open reminders (overdue first). For dashboards. */
export async function RemindersList({ limit = 10 }: { limit?: number }) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && !isRecruiterLike(user.role))) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("notes")
    .select("id, body, remind_at, entity_type, entity_id")
    .eq("author_id", user.id)
    .eq("done", false)
    .not("remind_at", "is", null)
    .order("remind_at")
    .limit(limit);
  const now = nowMs();
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="mb-2 font-semibold">My reminders</h2>
      <ul className="space-y-2 text-sm">
        {(data ?? []).map((n) => {
          const due = new Date(n.remind_at!).getTime() <= now;
          return (
            <li key={n.id}>
              <Link href={entityLink(user.role, n.entity_type, n.entity_id)} className="hover:underline">
                <span className={due ? "font-medium text-red-600" : "text-gray-500"}>
                  {new Date(n.remind_at!).toLocaleString()}
                </span>{" "}
                · {n.body.length > 80 ? n.body.slice(0, 80) + "…" : n.body}
              </Link>
            </li>
          );
        })}
        {!data?.length && <li className="text-gray-500">No open reminders.</li>}
      </ul>
    </section>
  );
}
