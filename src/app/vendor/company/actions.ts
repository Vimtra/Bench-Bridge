"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { recoveryLink } from "@/lib/access-links";
import type { FormState } from "@/components/ui";

export type LinkState = (NonNullable<FormState> & { link?: string }) | undefined;

const companySchema = z.object({
  name: z.string().trim().min(1, "Company name is required.").max(200),
  website: z.preprocess(
    (v) => {
      const s = typeof v === "string" ? v.trim() : "";
      if (!s) return undefined;
      return /^https?:\/\//i.test(s) ? s : `https://${s}`;
    },
    z.url("Enter a valid website.").max(300).optional(),
  ),
});

/** Vendor edits their own company's name and website (RLS limits this to their company). */
export async function updateCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireRole("vendor");
  if (!user.vendorCompanyId) return { error: "Your account isn't linked to a company." };

  const parsed = companySchema.safeParse({ name: formData.get("name"), website: formData.get("website") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vendor_companies")
    .update({ name: parsed.data.name, website: parsed.data.website ?? null })
    .eq("id", user.vendorCompanyId)
    .select("id");
  if (error || !data?.length) {
    console.error("company update failed", error?.message);
    return { error: "Could not save company details." };
  }
  await logActivity(user.id, "vendor_company.updated", "vendor_company", user.vendorCompanyId, parsed.data);
  revalidatePath("/vendor/company");
  revalidatePath("/vendor");
  return { message: "Company details saved." };
}

/** The caller's company, only if it is active (RLS hides blocked companies). */
async function activeCompanyId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("vendor_companies").select("id").maybeSingle();
  return data?.id ?? null;
}

const inviteSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required.").max(200),
  email: z.email("Enter a valid email.").transform((e) => e.toLowerCase()),
  phone: z.string().trim().max(40).optional(),
});

/**
 * Invite a colleague into the same vendor company. The account is created with the secret key
 * (app_metadata.vendor_company_id can't be set any other way), then we return a sign-in link
 * for the inviting vendor to share.
 */
export async function inviteColleague(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const user = await requireRole("vendor");
  const companyId = await activeCompanyId();
  if (!companyId || companyId !== user.vendorCompanyId) return { error: "Your company account isn't active." };

  const parsed = inviteSchema.safeParse({
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    phone: formData.get("phone") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { full_name, email, phone } = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true, // they prove ownership by using the link we hand over
    app_metadata: { vendor_company_id: companyId },
    user_metadata: { full_name, phone: phone ?? "" },
  });
  if (error) {
    if (error.code === "email_exists" || error.status === 422)
      return { error: "Someone with this email already has an account." };
    console.error("inviteColleague failed", error);
    return { error: "Could not create the account. Please try again." };
  }

  await logActivity(user.id, "vendor.invited", "profile", data.user.id, { email, full_name });
  revalidatePath("/vendor/company");

  const link = await recoveryLink(email);
  if (!link)
    return { error: `Account created for ${email}, but the sign-in link failed. Use "New sign-in link" in the team list.` };
  return { message: `Account created for ${full_name}. Send them this link so they can set a password:`, link };
}

/** New sign-in link for a colleague who has never signed in (e.g. the first link expired). */
export async function newColleagueLink(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const user = await requireRole("vendor");
  const targetId = String(formData.get("user_id") ?? "");
  const companyId = await activeCompanyId();
  if (!companyId || !targetId || targetId === user.id) return { error: "Not allowed." };

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("profiles")
    .select("email, role, status, vendor_company_id")
    .eq("id", targetId)
    .maybeSingle();
  if (!target || target.role !== "vendor" || target.vendor_company_id !== companyId || target.status !== "active")
    return { error: "Not allowed." };

  // Never hand out a takeover link for an account someone is already using.
  const { data: authUser } = await admin.auth.admin.getUserById(targetId);
  if (authUser?.user?.last_sign_in_at)
    return { error: "They've already signed in. They can use “Forgot password” if needed." };

  const link = await recoveryLink(target.email);
  if (!link) return { error: "Could not create a link. Please try again." };
  await logActivity(user.id, "vendor.invite_link_regenerated", "profile", targetId);
  return { message: "New link (works once):", link };
}
