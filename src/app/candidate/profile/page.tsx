import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { resumeDownloadUrl, type Candidate } from "@/lib/candidates";
import { PageHeader } from "@/components/AppShell";
import { CandidateForm } from "@/components/candidate/CandidateForm";
import { toFormValues } from "@/components/candidate/values";
import { saveMyProfile } from "../actions";
import { getPublicJob, profileGaps } from "@/lib/applications";
import { getPendingApply } from "@/lib/pending-apply";
import { ApplySteps } from "@/components/ApplySteps";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CandidateProfilePage({ searchParams }: Props) {
  await requireRole("candidate");
  const { apply } = await searchParams;
  const supabase = await createClient();
  const { data: me } = await supabase.from("candidates").select("*").maybeSingle<Candidate>();

  if (!me) {
    return <p className="text-sm text-red-600">Your candidate profile wasn&apos;t found. Please contact support.</p>;
  }

  const url = await resumeDownloadUrl(me.resume_path, `${me.first_name}-${me.last_name}-resume`);
  // Arrived from "Apply now" (shared link or job board) with an incomplete profile, or has a
  // shared-link application waiting on the profile (see lib/pending-apply.ts).
  const pending = await getPendingApply();
  const applyId = typeof apply === "string" ? apply : pending?.jobId;
  const found = applyId ? await getPublicJob(applyId) : null;
  const applyJob = found?.status === "open" ? found : null;
  const pipeline = Boolean(applyJob && pending?.jobId === applyJob.id);
  const gaps = profileGaps(me);

  return (
    <>
      <PageHeader
        title="My profile"
        description="Our bench sales team uses this to market you. Outside recruiters never see your contact details."
      />
      {pipeline && <ApplySteps current={2} />}
      {applyJob && (
        <div className="mb-5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
          <p>
            <strong>Almost there!</strong> Complete your profile to apply for{" "}
            <Link href={`/jobs/${applyJob.id}`} className="font-medium text-blue-700 hover:underline">
              {applyJob.title}
            </Link>
            . We&apos;ll send your application as soon as you save.
          </p>
          {gaps.length > 0 && <p className="mt-1">Still needed: {gaps.join(", ")}.</p>}
          {!me.resume_path && (
            <p className="mt-1">Tip: upload your resume with <strong>Upload &amp; auto-fill</strong> to fill most of this in.</p>
          )}
        </div>
      )}
      {!applyJob && gaps.length > 0 && (
        <p className="mb-4 rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
          Complete your profile before applying. Still needed: {gaps.join(", ")}.
        </p>
      )}
      <CandidateForm
        action={saveMyProfile}
        initial={toFormValues(me)}
        emailEditable={false}
        submitLabel={applyJob ? "Save and apply" : "Save profile"}
        hidden={applyJob ? { apply_job: applyJob.id } : undefined}
        currentResume={me.resume_path ? { name: "Download current resume", url } : null}
      />
    </>
  );
}
