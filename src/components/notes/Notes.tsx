import { createClient } from "@/lib/supabase/server";
import { isRecruiterLike } from "@/lib/roles";
import { getCurrentUser } from "@/lib/auth";
import { NoteForm } from "./NoteForm";
import { toggleNoteDone } from "./actions";
import { nowMs } from "@/lib/time";

type NoteRow = {
  id: string;
  body: string;
  remind_at: string | null;
  done: boolean;
  created_at: string;
  author_id: string;
  profiles: { full_name: string } | null;
};

/**
 * Notes + follow-up reminders on a candidate, job or submission. Staff only.
 * RLS: recruiters see their own notes; admins see everyone's.
 * `path` is the page to refresh after changes (the page embedding this).
 */
export async function Notes({
  entityType,
  entityId,
  path,
}: {
  entityType: "candidate" | "job" | "submission";
  entityId: string;
  path: string;
}) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && !isRecruiterLike(user.role))) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("notes")
    .select("id, body, remind_at, done, created_at, author_id, profiles(full_name)")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false })
    .returns<NoteRow[]>();
  const notes = data ?? [];
  const now = nowMs();

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="mb-3 font-semibold">Notes &amp; reminders</h2>
      <NoteForm entityType={entityType} entityId={entityId} path={path} />
      <ul className="mt-4 divide-y divide-gray-100">
        {notes.map((n) => {
          const due = n.remind_at && !n.done && new Date(n.remind_at).getTime() <= now;
          return (
            <li key={n.id} className={`py-2 text-sm ${n.done ? "text-gray-400" : ""}`}>
              <p className="whitespace-pre-wrap">{n.body}</p>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                <span>
                  {n.profiles?.full_name ?? "—"} · {new Date(n.created_at).toLocaleString()}
                </span>
                {n.remind_at && (
                  <span className={due ? "font-medium text-red-600" : ""}>
                    ⏰ {new Date(n.remind_at).toLocaleString()}
                    {due && " (due)"}
                  </span>
                )}
                {n.author_id === user.id && (
                  <form action={toggleNoteDone}>
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="done" value={String(!n.done)} />
                    <input type="hidden" name="path" value={path} />
                    <button type="submit" className="text-blue-700 hover:underline">
                      {n.done ? "Reopen" : n.remind_at ? "Mark done" : "Archive"}
                    </button>
                  </form>
                )}
              </div>
            </li>
          );
        })}
        {notes.length === 0 && <li className="py-2 text-sm text-gray-500">No notes yet.</li>}
      </ul>
    </section>
  );
}
