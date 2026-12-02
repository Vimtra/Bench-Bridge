import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/roles";

export type CurrentUser = {
  id: string;
  email: string;
  role: Role;
  fullName: string;
  phone: string | null;
  status: "active" | "blocked";
  vendorCompanyId: string | null;
};

/**
 * The signed-in user's profile, or null. Cached per request.
 * This is the single place session → profile is resolved (Data Access Layer).
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, role, full_name, phone, status, vendor_company_id")
    .eq("id", userId)
    .maybeSingle();

  if (!profile) return null;

  return {
    id: profile.id,
    email: profile.email,
    role: profile.role as Role,
    fullName: profile.full_name,
    phone: profile.phone,
    status: profile.status,
    vendorCompanyId: profile.vendor_company_id,
  };
});

/** Require a signed-in, active user. Redirects otherwise. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.status !== "active") redirect("/blocked");
  return user;
}

/** Require one of the given roles. Other signed-in users go to their own dashboard. */
export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  // A manager satisfies any page/action that allows recruiters.
  const allowed = roles.includes(user.role) || (user.role === "manager" && roles.includes("recruiter"));
  if (!allowed) redirect("/dashboard");
  return user;
}
