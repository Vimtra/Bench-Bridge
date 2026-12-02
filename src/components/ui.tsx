"use client";

import { createContext, use, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { buttonClass, inputClass, type ButtonVariant } from "@/lib/styles";
import type {
  FormHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

/** `confirm`: the action wants an explicit "yes, go ahead" before it will save. */
export type FormState = { error?: string; message?: string; confirm?: boolean } | undefined;

// ---------------------------------------------------------------------------
// ActionForm: submits to a server action WITHOUT React's automatic form reset,
// so a validation error never wipes what the user typed.
// ---------------------------------------------------------------------------
const PendingContext = createContext(false);

export function ActionForm({
  action,
  children,
  ...props
}: Omit<FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> & {
  action: (formData: FormData) => void | Promise<void>;
  ref?: Ref<HTMLFormElement>;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <PendingContext value={pending}>
      <form
        {...props}
        onSubmit={(e) => {
          e.preventDefault();
          const submitter = (e.nativeEvent as SubmitEvent).submitter;
          const formData = new FormData(e.currentTarget, submitter);
          startTransition(() => action(formData));
        }}
      >
        {children}
      </form>
    </PendingContext>
  );
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------
function Label({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {children}
    </label>
  );
}

export function Field({
  label,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <Label label={label} required={props.required}>
      <input {...props} className={inputClass} />
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </Label>
  );
}

export function Textarea({
  label,
  hint,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string }) {
  return (
    <Label label={label} required={props.required}>
      <textarea {...props} className={inputClass} />
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </Label>
  );
}

export function Select({
  label,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; children: ReactNode }) {
  return (
    <Label label={label} required={props.required}>
      <select {...props} className={inputClass}>
        {children}
      </select>
    </Label>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
export function SubmitButton({
  children,
  pendingText = "Please wait…",
  variant = "primary",
  size = "md",
}: {
  children: ReactNode;
  pendingText?: string;
  variant?: ButtonVariant;
  size?: "sm" | "md";
}) {
  const { pending: nativePending } = useFormStatus();
  const actionPending = use(PendingContext);
  const pending = nativePending || actionPending;
  return (
    <button type="submit" disabled={pending} className={buttonClass(variant, size)}>
      {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {pending ? pendingText : children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------
export function FormAlert({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error)
    return (
      <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {state.error}
      </p>
    );
  if (state.message)
    return (
      <p
        role="status"
        className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"
      >
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {state.message}
      </p>
    );
  return null;
}
