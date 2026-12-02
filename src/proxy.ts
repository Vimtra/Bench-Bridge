import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Paths that require a signed-in user. Role checks happen in each section's layout/page.
const PROTECTED_PREFIXES = ["/admin", "/recruiter", "/vendor", "/candidate", "/dashboard", "/account", "/notifications", "/search"];

// Signed-in users visiting these are sent to their dashboard.
const AUTH_PAGES = ["/login", "/signup"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!rawUrl || !key) return response; // setup page explains missing env
  const url = new URL(rawUrl).origin;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Refreshes the session cookie if needed and verifies the JWT.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;

  const redirectTo = (pathname: string, keepNext = false) => {
    const target = request.nextUrl.clone();
    target.pathname = pathname;
    target.search = keepNext ? `?next=${encodeURIComponent(path)}` : "";
    const redirect = NextResponse.redirect(target);
    // keep any refreshed auth cookies
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  if (!signedIn && PROTECTED_PREFIXES.some((p) => path === p || path.startsWith(p + "/"))) {
    return redirectTo("/login", true);
  }
  if (signedIn && AUTH_PAGES.some((p) => path === p || path.startsWith(p + "/"))) {
    return redirectTo("/dashboard");
  }

  return response;
}

export const config = {
  matcher: [
    // everything except static assets and images
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
