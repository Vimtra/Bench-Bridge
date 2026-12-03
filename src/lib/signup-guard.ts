import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * One account per person (owner decision): self sign-up is refused if the email, phone number
 * or name already belongs to an existing account. Staff-added candidates that have no account
 * yet don't count: signing up with their email/phone links to that record (handle_new_user).
 * Uses the secret key because visitors aren't signed in; returns only a message, never data.
 */
export async function signupConflict(input: {
  role: "candidate" | "vendor";
  email: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
}): Promise<string | null> {
  const admin = createAdminClient();
  const SIGN_IN = "Sign in instead, or use “Forgot password” if you don't remember it.";

  // Email: any account (candidate, recruiter, staff).
  const { data: byEmail } = await admin.from("profiles").select("id").ilike("email", likeExact(input.email)).limit(1);
  if (byEmail?.length) return `An account already exists with this email. ${SIGN_IN}`;

  if (input.role !== "candidate") return null;

  // Phone: compare the last 10 digits (same rule as the candidate duplicate check).
  const phone = (input.phone ?? "").replace(/\D/g, "").slice(-10);
  if (phone.length >= 7) {
    const [cands, profiles] = await Promise.all([
      admin.from("candidates").select("id").eq("phone_norm", phone).not("user_id", "is", null).limit(1),
      // profiles.phone is stored as typed: narrow by the last 4 digits, then compare digits.
      admin.from("profiles").select("phone").ilike("phone", `%${phone.slice(-4)}%`).limit(500),
    ]);
    const sameDigits = (p: string | null) => (p ?? "").replace(/\D/g, "").slice(-10) === phone;
    if (cands.data?.length || (profiles.data ?? []).some((p) => sameDigits(p.phone)))
      return `An account already exists with this phone number. ${SIGN_IN}`;
  }

  // Name: same first + last name (either order, any case) on a candidate who has an account.
  const f = likeExact(input.firstName ?? "");
  const l = likeExact(input.lastName ?? "");
  if (f && l) {
    const q = (a: string, b: string) =>
      admin.from("candidates").select("id").not("user_id", "is", null).ilike("first_name", a).ilike("last_name", b).limit(1);
    const [same, swapped] = await Promise.all([q(f, l), q(l, f)]);
    if (same.data?.length || swapped.data?.length)
      return `An account already exists with this name. If it's yours, ${SIGN_IN.charAt(0).toLowerCase()}${SIGN_IN.slice(1)}`;
  }
  return null;
}

/** Exact, case-insensitive match for ilike: collapse spaces and escape the wildcards. */
const likeExact = (s: string) => s.trim().replace(/\s+/g, " ").replace(/[\\%_]/g, (m) => `\\${m}`);
