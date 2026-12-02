import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/env";

/**
 * One-time sign-in link that lands on "Set a new password". We build it ourselves (instead of
 * Supabase emailing it) so it works without SMTP; the caller shows it to someone to pass on.
 * Secret key: call only after the caller's role check.
 */
export async function recoveryLink(email: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) {
    console.error("generateLink failed", error?.message);
    return null;
  }
  const params = new URLSearchParams({ token_hash: hash, type: "recovery", next: "/reset-password" });
  return `${siteUrl()}/auth/callback?${params}`;
}
