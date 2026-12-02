// Centralized env access with clear errors when something is missing.

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
    );
  }
  return value;
}

/** Project URL as an origin only, e.g. https://abc.supabase.co (any pasted path like /rest/v1/ is dropped). */
export const supabaseUrl = () =>
  new URL(required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL)).origin;

export const supabasePublishableKey = () =>
  required(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );

export const supabaseSecretKey = () =>
  required("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY);

export const siteUrl = () =>
  (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

/** AI provider used for resume parsing (Phase 3). */
export type AiProvider = "gemini" | "claude";

export function aiConfig(): { provider: AiProvider; apiKey: string | undefined } {
  const provider: AiProvider =
    process.env.AI_PROVIDER === "claude" ? "claude" : "gemini";
  const apiKey =
    provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.ANTHROPIC_API_KEY;
  return { provider, apiKey };
}
