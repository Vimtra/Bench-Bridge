"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notify";
import { notifyUnclaimedReviewers } from "@/lib/unclaimed-notify";
import { siteUrl } from "@/lib/env";
import type { FormState } from "@/components/ui";
import { safePath } from "@/lib/safe-path";
import { signupConflict } from "@/lib/signup-guard";
import { parseApplyNext, pendingApplyMetadata } from "@/lib/pending-apply";

/** Only allow same-site relative redirects. */
const safeNext = (value: FormDataEntryValue | null) => safePath(value);

const passwordSchema = z.string().min(8, "Password must be at least 8 characters.");

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ email: z.email("Enter a valid email."), password: z.string().min(1, "Enter your password.") })
    .safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed")
      return { error: "Please verify your email first. Check your inbox for the link." };
    return { error: "Invalid email or password." };
  }
  redirect(safeNext(formData.get("next")));
}

const candidateSignup = z.object({
  first_name: z.string().trim().min(1, "First name is required."),
  last_name: z.string().trim().min(1, "Last name is required."),
  email: z.email("Enter a valid email."),
  phone: z.string().trim().min(7, "Enter a valid phone number."),
  password: passwordSchema,
});

const vendorSignup = z.object({
  full_name: z.string().trim().min(1, "Your name is required."),
  company_name: z.string().trim().min(1, "Company name is required."),
  company_website: z.string().trim().optional(),
  email: z.email("Enter a valid email."),
  phone: z.string().trim().min(7, "Enter a valid phone number."),
  password: passwordSchema,
});

export async function signup(_prev: FormState, formData: FormData): Promise<FormState> {
  const role = formData.get("role") === "vendor" ? "vendor" : "candidate";
  const raw = Object.fromEntries(formData.entries());

  if (raw.password !== raw.confirm_password) return { error: "Passwords do not match." };

  let email: string;
  let password: string;
  let metadata: Record<string, string>;

  if (role === "vendor") {
    const parsed = vendorSignup.safeParse(raw);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    ({ email, password } = parsed.data);
    metadata = {
      role,
      full_name: parsed.data.full_name,
      company_name: parsed.data.company_name,
      company_website: parsed.data.company_website ?? "",
      phone: parsed.data.phone,
    };
  } else {
    const parsed = candidateSignup.safeParse(raw);
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    ({ email, password } = parsed.data);
    metadata = {
      role,
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      full_name: `${parsed.data.first_name} ${parsed.data.last_name}`,
      phone: parsed.data.phone,
    };
  }

  // A shared job link's apply step survives sign-up (and the email-verification link).
  const next = role === "candidate" ? safeNext(formData.get("next")) : "/dashboard";
  // ...and is also saved on the account, so the pipeline (profile → auto-apply) resumes even if
  // that link is lost: see lib/pending-apply.ts.
  const pending = role === "candidate" ? parseApplyNext(next) : null;
  Object.assign(metadata, pendingApplyMetadata(pending));

  // One account per person: refuse a second account with the same email, phone or name.
  const conflict = await signupConflict({
    role,
    email,
    phone: metadata.phone,
    firstName: metadata.first_name,
    lastName: metadata.last_name,
  });
  if (conflict) return { error: conflict };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: metadata,
      emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });

  if (error) {
    if (error.code === "user_already_exists")
      return { error: "An account with this email already exists. Try logging in." };
    if (error.code === "weak_password") return { error: error.message };
    if (error.code === "email_address_invalid")
      return { error: "This email address isn't accepted. Please use a real work or personal email." };
    if (error.code === "over_email_send_rate_limit" || error.status === 429)
      return { error: "Too many sign-up attempts right now. Please wait a minute and try again." };
    console.error("signup failed", error);
    return { error: "Could not create your account. Please try again." };
  }

  // Supabase hides an existing email by returning a user with no identities (and sends nothing).
  if (data.user && (data.user.identities?.length ?? 0) === 0)
    return { error: "An account already exists with this email. Sign in instead, or use “Forgot password”." };

  // Tell recruiters about the new candidate (the owner if the record was already claimed).
  // `identities` is empty when Supabase hides that the email already exists — skip then.
  // Skipped for sign-ups from a recruiter's shared link: they're assigned to that recruiter
  // (who is notified) as soon as they reach the apply step.
  const referred = Boolean(pending?.ref);
  if (role === "candidate" && !referred && data.user && (data.user.identities?.length ?? 0) > 0) {
    await announceCandidateSignup(data.user.id);
  }

  // If email confirmation is turned off in Supabase, the user is signed in right away.
  if (data.session) redirect(next);
  redirect(`/check-email?email=${encodeURIComponent(email)}${pending ? "&apply=1" : ""}`);
}

async function announceCandidateSignup(userId: string) {
  try {
    const { data: c } = await createAdminClient()
      .from("candidates")
      .select("id, first_name, last_name, owner_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!c) return;
    if (c.owner_id) {
      await notifyUsers([c.owner_id], {
        type: "candidate.account_created",
        title: `${c.first_name} ${c.last_name} created a BenchBridge account`,
        link: `/recruiter/candidates/${c.id}`,
      });
    } else {
      await notifyUnclaimedReviewers({
        type: "candidate.signed_up",
        title: "A new candidate signed up",
        body: "Open the unclaimed queue to claim or assign them.",
      });
    }
  } catch (e) {
    console.error("signup notification failed", e);
  }
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function forgotPassword(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const parsed = z.email("Enter a valid email.").safeParse(formData.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${siteUrl()}/auth/callback?next=/reset-password`,
  });
  if (error && isRateLimited(error)) return { error: RATE_LIMITED };
  // Same message whether or not the account exists.
  return {
    message: "If an account exists for that email, we've sent a reset link and code.",
    email: parsed.data,
  };
}

// ---------- email codes (OTP) --------------------------------------------------
// Every Supabase auth email carries both a link and a one-time code ({{ .Token }} in the
// email templates), so users can finish on any device without clicking the link.

/** FormState plus the email the code was sent to (so the form can show the code step). */
export type CodeState = (NonNullable<FormState> & { email?: string }) | undefined;

const RATE_LIMITED = "Too many emails requested. Please wait a minute and try again.";
const isRateLimited = (e: { status?: number; code?: string }) =>
  e.status === 429 || e.code === "over_email_send_rate_limit" || e.code === "over_request_rate_limit";

const codeSchema = z.object({
  email: z.email("Enter a valid email."),
  token: z
    .string()
    .trim()
    .regex(/^\d{6,10}$/, "Enter the code from the email (numbers only)."),
});

/** Check a code from a sign-up, sign-in or password-reset email and sign the user in. */
export async function verifyEmailCode(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const parsed = codeSchema.safeParse({ email: formData.get("email"), token: formData.get("token") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(formData.get("email") ?? "") };
  const purpose = formData.get("purpose");
  const type = purpose === "signup" ? "signup" : purpose === "recovery" ? "recovery" : "email";

  const supabase = await createClient();
  let { error } = await supabase.auth.verifyOtp({ email: parsed.data.email, token: parsed.data.token, type });
  // Sign-up confirmation codes are accepted as "signup" or "email" depending on the Auth version.
  if (error && type === "signup" && !isRateLimited(error)) {
    ({ error } = await supabase.auth.verifyOtp({ email: parsed.data.email, token: parsed.data.token, type: "email" }));
  }
  if (error) {
    if (isRateLimited(error)) return { error: "Too many attempts. Please wait a minute.", email: parsed.data.email };
    return { error: "That code is wrong or has expired. Check the latest email, or send a new code.", email: parsed.data.email };
  }
  // A pending shared-link application resumes from /dashboard (lib/pending-apply.ts).
  redirect(type === "recovery" ? "/reset-password" : safeNext(formData.get("next")));
}

/** Email a sign-in code (and link) to an existing account: sign in without a password. */
export async function sendLoginCode(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const parsed = z.email("Enter a valid email.").safeParse(formData.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const next = safeNext(formData.get("next"));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    // Never creates accounts: sign-up stays on the sign-up pages (role + details).
    options: { shouldCreateUser: false, emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error && isRateLimited(error)) return { error: RATE_LIMITED };
  // Same answer whether or not the account exists.
  return { message: "If an account exists for that email, we've sent a sign-in code.", email: parsed.data };
}

/** Send the sign-up confirmation email (link + code) again. */
export async function resendSignupCode(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const parsed = z.email("Enter a valid email.").safeParse(formData.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data,
    options: { emailRedirectTo: `${siteUrl()}/auth/callback?next=/dashboard` },
  });
  if (error && isRateLimited(error)) return { error: RATE_LIMITED, email: parsed.data };
  return { message: "A new code is on its way. Use the code in the latest email.", email: parsed.data };
}

export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (formData.get("password") !== formData.get("confirm_password"))
    return { error: "Passwords do not match." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: "Your reset link has expired. Please request a new one." };
  redirect("/dashboard");
}
