"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import type { FormState } from "@/components/ui";

const schema = z.object({
  company_name: z.string().trim().min(1, "Company name is required.").max(200),
  duplicate_client_window_days: z.coerce
    .number({ error: "Window must be a number." })
    .int("Window must be whole days.")
    .min(0, "Window can't be negative.")
    .max(3650),
  rtr_email_template: z.string().trim().min(1, "RTR template is required.").max(10000),
  vendor_email_template: z.string().trim().min(1, "Vendor email template is required.").max(10000),
});

/** Settings are only writable with the secret key, after the admin check. */
export async function saveSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireRole("admin");
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const admin = createAdminClient();
  const { error } = await admin
    .from("settings")
    .upsert(Object.entries(parsed.data).map(([key, value]) => ({ key, value })), { onConflict: "key" });
  if (error) {
    console.error("saveSettings failed", error.message);
    return { error: "Could not save settings." };
  }
  await logActivity(me.id, "settings.updated", "settings", null, {
    company_name: parsed.data.company_name,
    duplicate_client_window_days: parsed.data.duplicate_client_window_days,
  });
  revalidatePath("/", "layout");
  return { message: "Settings saved." };
}
