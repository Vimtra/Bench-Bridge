"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/components/ui";
import { recoveryLink } from "@/lib/access-links";

async function logActivity(
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  await supabase.from("activity_log").insert({
    actor_id: data?.claims?.sub,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  });
}

const recruiterSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required."),
  email: z.email("Enter a valid email."),
  phone: z.string().trim().optional(),
  password: z.string().min(8, "Temporary password must be at least 8 characters."),
  role: z.enum(["recruiter", "manager"]).default("recruiter"),
});

/** Admin creates a recruiter account with a temporary password. */
export async function createRecruiter(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");

  const parsed = recruiterSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { full_name, email, phone, password, role } = parsed.data;
  const roleLabel = role === "manager" ? "Bench sales manager" : "Recruiter";

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role }, // only settable with the secret key
    user_metadata: { full_name, phone: phone ?? "" },
  });

  if (error) {
    if (error.code === "email_exists" || error.status === 422)
      return { error: "A user with this email already exists." };
    console.error("createRecruiter failed", error);
    return { error: `Could not create the ${roleLabel.toLowerCase()}. Please try again.` };
  }

  await logActivity(`${role}.created`, "profile", data.user.id, { email, full_name });
  revalidatePath("/admin/users");
  return {
    message: `${roleLabel} ${full_name} created. Share the temporary password with them privately; they can change it under Account.`,
  };
}

/** Block or unblock any non-admin user. Blocking also signs them out everywhere. */
export async function setUserStatus(formData: FormData) {
  const me = await requireRole("admin");
  const userId = String(formData.get("user_id") ?? "");
  const status = formData.get("status") === "blocked" ? "blocked" : "active";
  if (!userId || userId === me.id) return;

  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("role").eq("id", userId).single();
  if (!target || target.role === "admin") return;

  await admin.from("profiles").update({ status }).eq("id", userId);
  // Ban at the auth level too, so existing sessions stop working.
  await admin.auth.admin.updateUserById(userId, {
    ban_duration: status === "blocked" ? "876000h" : "none",
  });

  await logActivity(status === "blocked" ? "user.blocked" : "user.unblocked", "profile", userId);
  revalidatePath("/admin/users");
}

export type AccessLinkState = { error?: string; message?: string; link?: string } | undefined;

/**
 * "Reset access": one-time link that signs the user in and asks for a new password.
 * Shown to the admin to pass on privately (no SMTP needed). Not for admins.
 */
export async function resetAccess(_prev: AccessLinkState, formData: FormData): Promise<AccessLinkState> {
  await requireRole("admin");
  const userId = String(formData.get("user_id") ?? "");
  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("email, role, status").eq("id", userId).maybeSingle();
  if (!target || target.role === "admin") return { error: "Not allowed." };
  if (target.status !== "active") return { error: "Unblock the user first." };
  const link = await recoveryLink(target.email);
  if (!link) return { error: "Could not create a link." };
  await logActivity("user.access_reset", "profile", userId, { email: target.email });
  return { message: `One-time sign-in link for ${target.email}:`, link };
}

/** Block or unblock a vendor company. Blocking also blocks (and signs out) all its users. */
export async function setCompanyStatus(formData: FormData) {
  await requireRole("admin");
  const companyId = String(formData.get("company_id") ?? "");
  const status = formData.get("status") === "blocked" ? "blocked" : "active";
  if (!z.uuid().safeParse(companyId).success) return;

  const admin = createAdminClient();
  await admin.from("vendor_companies").update({ status }).eq("id", companyId);
  const { data: members } = await admin.from("profiles").select("id").eq("vendor_company_id", companyId);
  for (const m of members ?? []) {
    await admin.from("profiles").update({ status }).eq("id", m.id);
    await admin.auth.admin.updateUserById(m.id, { ban_duration: status === "blocked" ? "876000h" : "none" });
  }
  await logActivity(status === "blocked" ? "vendor_company.blocked" : "vendor_company.unblocked", "vendor_company", companyId, {
    users: members?.length ?? 0,
  });
  revalidatePath("/admin/vendors");
  revalidatePath("/admin/users");
}

/** Promote a recruiter to bench sales manager, or move a manager back to recruiter. */
export async function setStaffRole(formData: FormData) {
  await requireRole("admin");
  const userId = String(formData.get("user_id") ?? "");
  const role = formData.get("role") === "manager" ? "manager" : "recruiter";
  if (!z.uuid().safeParse(userId).success) return;

  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (!target || !["recruiter", "manager"].includes(target.role)) return; // staff only
  const { data: authUser } = await admin.auth.admin.getUserById(userId);
  // app_metadata is the source of truth; the DB trigger syncs the profile role from it.
  await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...(authUser?.user?.app_metadata ?? {}), role },
  });
  await logActivity(role === "manager" ? "user.promoted_manager" : "user.set_recruiter", "profile", userId);
  revalidatePath("/admin/users");
}
