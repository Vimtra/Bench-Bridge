import Link from "next/link";
import { ApplySteps } from "@/components/ApplySteps";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BOARD_COLUMNS, type BoardJob } from "@/lib/job-board";
import { WORK_MODE_LABEL, formatRate } from "@/lib/constants";
import { matchBreakdown } from "@/lib/match";
import type { Candidate } from "@/lib/candidates";
import { Tags } from "@/components/JobBadges";
import { MatchBadge } from "@/components/candidate/MatchBadge";
import { SubmitButton } from "@/components/ui";
import { applyToJob } from "../../actions";
import { profileGaps } from "@/lib/applications";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CandidateJobPage({ params, searchParams }: Props) {
  await requireRole("candidate");
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data: job }, { data: me }, { data: mine }] = await Promise.all([
    supabase.from("job_board").select(BOARD_COLUMNS).eq("id", id).maybeSingle<BoardJob>(),
    supabase.from("candidates").select("*").maybeSingle<Candidate>(),
    supabase.from("my_applications").select("status").eq("job_id", id).maybeSingle(),
  ]);

  // Not on the board (closed/filled) but the candidate has history with it → show status only.
  if (!job) {
    if (mine) {
      return (
        <>
          <Link href="/candidate/applications" className="text-sm text-blue-700 hover:underline">
            ← My applications
          </Link>
          <p className="mt-4 text-sm text-gray-700">
            This job is no longer open. Your status: <strong>{mine.status}</strong>
          </p>
        </>
      );
    }
    notFound();
  }

  const match = me ? matchBreakdown(me, job) : null;

  return (
    <>
      <Link href="/candidate/jobs" className="text-sm text-blue-700 hover:underline">
        ← All jobs
      </Link>

      {sp.applied && sp.steps && (
        <div className="mt-4">
          <ApplySteps current={3} done />
        </div>
      )}
      {sp.applied && (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Application sent. A recruiter will review it and contact you.
        </p>
      )}
      {sp.error === "applied" && (
        <p className="mt-4 rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900">You already applied to this job.</p>
      )}
      {sp.error === "closed" && (
        <p className="mt-4 rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900">This job is no longer open.</p>
      )}

      <div className="mt-4 mb-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{job.title}</h1>
        {match && me?.skills?.length ? <MatchBadge score={match.score} /> : null}
      </div>
      <p className="mb-6 text-sm text-gray-600">
        {job.location || "Location flexible"} · {WORK_MODE_LABEL[job.work_mode]}
        {job.duration ? ` · ${job.duration}` : ""} · Posted {new Date(job.created_at).toLocaleDateString()}
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-gray-200 bg-white p-5 lg:col-span-2">
          <h2 className="mb-2 font-semibold">Description</h2>
          <p className="whitespace-pre-wrap text-sm text-gray-800">{job.description || "No description provided."}</p>
        </section>

        <aside className="space-y-4">
          <div className="rounded-lg border border-gray-200 bg-white p-5 text-sm">
            <dl className="space-y-2">
              <div>
                <dt className="text-gray-500">Pay rate</dt>
                <dd>{job.candidate_pay_rate ? formatRate(job.candidate_pay_rate) : "Discussed with your recruiter"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Employment type</dt>
                <dd>{job.employment_types.join(", ") || "—"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Visa accepted</dt>
                <dd>{job.visa_allowed.length ? job.visa_allowed.join(", ") : "Any"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Minimum experience</dt>
                <dd>{job.experience_min != null ? `${job.experience_min} years` : "—"}</dd>
              </div>
              <div>
                <dt className="mb-1 text-gray-500">Skills</dt>
                <dd>
                  <Tags items={job.skills} />
                </dd>
              </div>
              {match && match.missingSkills.length > 0 && me?.skills?.length ? (
                <div>
                  <dt className="mb-1 text-gray-500">Not on your profile</dt>
                  <dd>
                    <Tags items={match.missingSkills} />
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="rounded-lg border border-gray-200 bg-white p-5">
            {mine ? (
              <p className="text-sm">
                Your status: <strong>{mine.status}</strong>
              </p>
            ) : (
              <form action={applyToJob}>
                <input type="hidden" name="job_id" value={job.id} />
                <SubmitButton pendingText="Applying…">Apply now</SubmitButton>
                {me && profileGaps(me).length > 0 && (
                  <p className="mt-2 text-xs text-gray-500">
                    You&apos;ll be asked to complete your profile first ({profileGaps(me).join(", ")}).
                  </p>
                )}
              </form>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
