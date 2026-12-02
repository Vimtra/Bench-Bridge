"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ActionForm, Field, FormAlert, SubmitButton } from "@/components/ui";
import {
  forgotPassword,
  login,
  resendSignupCode,
  resetPassword,
  sendLoginCode,
  signup,
  verifyEmailCode,
} from "@/app/auth/actions";

export function LoginForm({ next, initialError }: { next?: string; initialError?: string }) {
  const [state, action] = useActionState(login, initialError ? { error: initialError } : undefined);
  const [withCode, setWithCode] = useState(false);
  if (withCode) {
    return (
      <div className="space-y-4">
        <LoginCodeForm next={next} />
        <button type="button" onClick={() => setWithCode(false)} className="text-sm text-blue-700 hover:underline">
          Sign in with your password instead
        </button>
      </div>
    );
  }
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <FormAlert state={state} />
      <div className="flex items-center justify-between">
        <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
        <Link href="/forgot-password" className="text-sm text-blue-700 hover:underline">
          Forgot password?
        </Link>
      </div>
      <button type="button" onClick={() => setWithCode(true)} className="text-sm text-blue-700 hover:underline">
        Email me a sign-in code instead
      </button>
    </ActionForm>
  );
}

/** Step 1: email a sign-in code. Step 2: enter it. */
function LoginCodeForm({ next }: { next?: string }) {
  const [state, action] = useActionState(sendLoginCode, undefined);
  if (state?.email) {
    return (
      <div className="space-y-4">
        <FormAlert state={{ message: state.message }} />
        <CodeForm email={state.email} purpose="login" next={next} submitLabel="Sign in" />
      </div>
    );
  }
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <FormAlert state={state} />
      <SubmitButton pendingText="Sending…">Email me a code</SubmitButton>
    </ActionForm>
  );
}

/** Enter the one-time code from a BenchBridge email (sign-up, sign-in or password reset). */
export function CodeForm({
  email,
  purpose,
  next,
  submitLabel,
}: {
  email: string;
  purpose: "signup" | "login" | "recovery";
  next?: string;
  submitLabel: string;
}) {
  const [state, action] = useActionState(verifyEmailCode, undefined);
  return (
    <ActionForm action={action} className="space-y-3">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="purpose" value={purpose} />
      {next && <input type="hidden" name="next" value={next} />}
      <Field
        label={`Code sent to ${email}`}
        name="token"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6,10}"
        maxLength={10}
        placeholder="123456"
        required
      />
      <FormAlert state={state} />
      <SubmitButton pendingText="Checking…">{submitLabel}</SubmitButton>
    </ActionForm>
  );
}

/** On "Check your email": confirm the new account with the code, or get a new one. */
export function SignupCodeForm({ email }: { email: string }) {
  const [resent, resend] = useActionState(resendSignupCode, undefined);
  return (
    <div className="space-y-3">
      <CodeForm email={email} purpose="signup" submitLabel="Verify and continue" />
      <ActionForm action={resend}>
        <input type="hidden" name="email" value={email} />
        <FormAlert state={resent} />
        <button type="submit" className="mt-1 text-sm text-blue-700 hover:underline">
          Didn&apos;t get it? Send a new code
        </button>
      </ActionForm>
    </div>
  );
}

export function CandidateSignupForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signup, undefined);
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="role" value="candidate" />
      {next && <input type="hidden" name="next" value={next} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" name="first_name" autoComplete="given-name" required />
        <Field label="Last name" name="last_name" autoComplete="family-name" required />
      </div>
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Phone" name="phone" type="tel" autoComplete="tel" required />
      <PasswordFields />
      <FormAlert state={state} />
      <SubmitButton pendingText="Creating account…">Create candidate account</SubmitButton>
    </ActionForm>
  );
}

export function VendorSignupForm() {
  const [state, action] = useActionState(signup, undefined);
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="role" value="vendor" />
      <Field label="Company name" name="company_name" autoComplete="organization" required />
      <Field label="Company website" name="company_website" type="url" placeholder="https://" />
      <Field label="Your name" name="full_name" autoComplete="name" required />
      <Field label="Work email" name="email" type="email" autoComplete="email" required />
      <Field label="Phone" name="phone" type="tel" autoComplete="tel" required />
      <PasswordFields />
      <FormAlert state={state} />
      <SubmitButton pendingText="Creating account…">Create recruiter account</SubmitButton>
    </ActionForm>
  );
}

function PasswordFields() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters"
        required
      />
      <Field
        label="Confirm password"
        name="confirm_password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        required
      />
    </div>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(forgotPassword, undefined);
  if (state?.email) {
    return (
      <div className="space-y-4">
        <FormAlert state={{ message: `${state.message} Click the link, or enter the code here.` }} />
        <CodeForm email={state.email} purpose="recovery" submitLabel="Continue" />
      </div>
    );
  }
  return (
    <ActionForm action={action} className="space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <FormAlert state={state} />
      <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordForm() {
  const [state, action] = useActionState(resetPassword, undefined);
  return (
    <ActionForm action={action} className="space-y-4">
      <PasswordFields />
      <FormAlert state={state} />
      <SubmitButton pendingText="Saving…">Set new password</SubmitButton>
    </ActionForm>
  );
}
