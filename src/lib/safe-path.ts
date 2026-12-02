/**
 * A same-site path to redirect to, or `fallback`.
 * `startsWith("/")` alone is not enough: browsers read "/\evil.com" and "/\t/evil.com" as
 * "//evil.com" (another site). Parsing against a dummy origin catches every such trick.
 */
export function safePath(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  const base = "http://same-site.invalid";
  try {
    const url = new URL(value, base);
    return url.origin === base ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
