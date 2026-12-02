import "server-only";
import { createClient } from "@/lib/supabase/server";
import { cleanRef } from "@/lib/applications";

/**
 * The "apply from a shared job link" pipeline: 1 create account → 2 complete profile → 3 applied.
 *
 * The job being applied for is remembered on the candidate's own account (auth user_metadata
 * `apply_job` / `apply_ref`), not only in the URL. So the pipeline resumes even when the
 * `?next=` link is lost: email verification landing on the Site URL, signing in later from the
 * plain login page, or opening the verification email on another device.
 * user_metadata is user-editable, which is fine: it's only a hint. The job must still be open
 * and the ref still goes through every check in `assignFromSharedLink`.
 */
export type PendingApply = { jobId: string; ref: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/jobs/<id>/apply[?ref=<id>]` — the only `next` value that starts the pipeline. */
export const APPLY_NEXT = /^\/jobs\/([0-9a-f-]{36})\/apply(?:\?ref=([0-9a-f-]{36}))?$/i;

/** Parse an apply `next` link into the pending job (null if it isn't one). */
export function parseApplyNext(next: string | null | undefined): PendingApply | null {
  const m = next?.match(APPLY_NEXT);
  if (!m || !UUID.test(m[1])) return null;
  return { jobId: m[1], ref: cleanRef(m[2]) };
}

/** The apply step's URL for a pending job. */
export const applyPath = (p: PendingApply) => `/jobs/${p.jobId}/apply${p.ref ? `?ref=${p.ref}` : ""}`;

/** user_metadata keys to store at sign-up (empty when not applying). */
export function pendingApplyMetadata(p: PendingApply | null): Record<string, string> {
  return p ? { apply_job: p.jobId, apply_ref: p.ref ?? "" } : {};
}

/** The signed-in user's pending application, if any. One Auth API call: use on landing pages only. */
export async function getPendingApply(): Promise<PendingApply | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const meta = data.user?.user_metadata ?? {};
  const jobId = typeof meta.apply_job === "string" && UUID.test(meta.apply_job) ? meta.apply_job : null;
  return jobId ? { jobId, ref: cleanRef(meta.apply_ref) } : null;
}

/** Remember the job for the signed-in user (no-op if it's already the pending one). Never throws. */
export async function setPendingApply(p: PendingApply): Promise<void> {
  try {
    const current = await getPendingApply();
    if (current?.jobId === p.jobId && current.ref === p.ref) return;
    const supabase = await createClient();
    await supabase.auth.updateUser({ data: pendingApplyMetadata(p) });
  } catch (e) {
    console.error("setPendingApply failed", e);
  }
}

/** Forget the pending job once its apply attempt has finished (only if it's this job). Never throws. */
export async function clearPendingApply(jobId?: string): Promise<void> {
  try {
    const current = await getPendingApply();
    if (!current || (jobId && current.jobId !== jobId)) return;
    const supabase = await createClient();
    await supabase.auth.updateUser({ data: { apply_job: null, apply_ref: null } });
  } catch (e) {
    console.error("clearPendingApply failed", e);
  }
}
