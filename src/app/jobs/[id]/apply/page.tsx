import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { applyAsCandidate, applyRedirect, assignFromSharedLink, cleanRef, getPublicJob } from "@/lib/applications";
import type { Candidate } from "@/lib/candidates";
import { clearPendingApply, setPendingApply } from "@/lib/pending-apply";

/**
 * "Apply now" from a shared job link. Always redirects (never renders):
 *   not signed in      → candidate sign-in (with a sign-up option), then back here
 *   not a candidate    → back to the job page with a note
 *   ?ref=<recruiter>   → an unowned candidate becomes that recruiter's candidate (shared link)
 *   profile incomplete → profile page; saving it applies automatically
 *   otherwise          → applied
 * A page (not a route handler) so that redirects from sign-in/sign-up server actions
 * land the browser on the final URL. Linked with a plain <a> so it's never prefetched.
 */
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ApplyFromLinkPage({ params, searchParams }: Props) {
  const { id } = await params;
  const ref = cleanRef((await searchParams).ref);
  const self = `/jobs/${id}/apply${ref ? `?ref=${ref}` : ""}`;

  const user = await getCurrentUser();
  const job = await getPublicJob(id);
  if (!job || job.status !== "open") {
    // A job that closed while the candidate was signing up: stop resuming it.
    if (user?.role === "candidate") await clearPendingApply(id);
    if (!job) redirect("/");
    redirect(`/jobs/${id}?error=closed`);
  }

  if (!user) redirect(`/login?next=${encodeURIComponent(self)}`);
  if (user.status !== "active") redirect("/blocked");
  if (user.role !== "candidate") redirect(`/jobs/${id}?error=staff`);

  const supabase = await createClient();
  const { data: me } = await supabase.from("candidates").select("*").maybeSingle<Candidate>();
  if (!me) {
    await setPendingApply({ jobId: id, ref });
    redirect(`/candidate/profile?apply=${id}`);
  }

  // Before the profile check, so the recruiter can follow up even if the profile is unfinished.
  await assignFromSharedLink(me, ref, id);

  // (candidate pages are dynamic, so no cache revalidation is needed here)
  const result = await applyAsCandidate(user.id, me, id);
  // Step 2 (profile) still to do: remember the job so any later sign-in comes back here.
  // Otherwise the pipeline is finished.
  if (result === "incomplete") await setPendingApply({ jobId: id, ref });
  else await clearPendingApply(id);
  redirect(applyRedirect(result, id, true));
}
