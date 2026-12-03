import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safePath } from "@/lib/safe-path";

// Relative Location, so it works however the portal was opened (IP, PC name or domain).
// request.nextUrl.origin is "0.0.0.0" when the server listens on all interfaces.
const go = (path: string) => new NextResponse(null, { status: 303, headers: { Location: path } });

// Handles links from Supabase emails (sign-up verification, password reset).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safePath(searchParams.get("next"));

  const supabase = await createClient();

  const code = searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return go(next);
    // Supabase already verified the email before redirecting here; only the automatic sign-in
    // failed (link opened late or in another browser). Ask them to sign in, keeping `next`.
    return go(`/login?error=link_signin&next=${encodeURIComponent(next)}`);
  }

  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return go(next);
  }

  return go("/login?error=link_expired");
}
