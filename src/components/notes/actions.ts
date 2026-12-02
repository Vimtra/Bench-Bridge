"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/components/ui";

const ENTITY_TYPES = ["candidate", "job", "submission"] as const;

const noteSchema = z.object({
  entity_type: z.enum(ENTITY_TYPES),
  entity_id: z.uuid(),
  body: z.string().trim().min(1, "Write a note.").max(5000),
  remind_at: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? new Date(v) : null),
    z.date({ error: "Invalid reminder date." }).nullable(),
  ),
  path: z.string().startsWith("/").max(300),
});

/** Can the caller see the thing being annotated? (RLS decides: owners/admin only.) */
async function canSee(entityType: (typeof ENTITY_TYPES)[number], entityId: string) {
  const supabase = await createClient();
  const table = entityType === "candidate" ? "candidates" : entityType === "job" ? "jobs" : "submissions";
  const { data } = await supabase.from(table).select("id").eq("id", entityId).maybeSingle();
  return Boolean(data);
}

export async function addNote(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("admin", "recruiter");
  const parsed = noteSchema.safeParse({
    entity_type: formData.get("entity_type"),
    entity_id: formData.get("entity_id"),
    body: formData.get("body"),
    // datetime-local carries no zone; the browser sends its offset in tz_offset (minutes)
    remind_at: localToIso(formData.get("remind_at"), formData.get("tz_offset")),
    path: formData.get("path"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (!(await canSee(d.entity_type, d.entity_id))) return { error: "Not allowed." };

  const supabase = await createClient();
  const { error } = await supabase.from("notes").insert({
    entity_type: d.entity_type,
    entity_id: d.entity_id,
    author_id: user.id,
    body: d.body,
    remind_at: d.remind_at?.toISOString() ?? null,
  });
  if (error) {
    console.error("addNote failed", error.message);
    return { error: "Could not save the note." };
  }
  revalidatePath(d.path);
  return { message: d.remind_at ? "Note saved with reminder." : "Note saved." };
}

/** Toggle a note/reminder done. RLS: author (or admin) only. */
export async function toggleNoteDone(formData: FormData) {
  await requireRole("admin", "recruiter");
  const id = String(formData.get("id") ?? "");
  const done = formData.get("done") === "true";
  const path = String(formData.get("path") ?? "/");
  if (!z.uuid().safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("notes").update({ done }).eq("id", id);
  revalidatePath(path.startsWith("/") ? path : "/");
}

function localToIso(value: FormDataEntryValue | null, offset: FormDataEntryValue | null): string | null {
  if (typeof value !== "string" || !value) return null;
  const mins = Number(offset);
  // value like 2026-12-05T09:30 in the user's local time; getTimezoneOffset() = UTC - local (minutes)
  const utc = new Date(value + "Z").getTime() + (Number.isFinite(mins) ? mins : 0) * 60_000;
  return new Date(utc).toISOString();
}
