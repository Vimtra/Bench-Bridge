"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** RLS limits both to the caller's own notifications. */
export async function markAllRead() {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  revalidatePath("/notifications");
}

export async function clearRead() {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("notifications").delete().not("read_at", "is", null);
  revalidatePath("/notifications");
}
