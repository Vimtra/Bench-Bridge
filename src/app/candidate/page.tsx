import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BOARD_COLUMNS, type BoardJob } from "@/lib/job-board";
import { WORK_MODE_LABEL } from "@/lib/constants";
import { matchScore } from "@/lib/match";
import type { Candidate } from "@/lib/candidates";
import { PageHeader, StatCard } from "@/components/AppShell";
import { MatchBadge } from "@/components/candidate/MatchBadge";
import { CandidateStatusBadge } from "@/components/candidate/CandidateStatusBadge";
import { applyPath, getPendingApply } from "@/lib/pending-apply";
import { getPublicJob } from "@/lib/applications";

/** Which profile fields are still missing (drives the checklist). */
function missingFields(c: Candidate): string[] {
  const missing: string[] = [];
  if (!c.resume_path) missing.push("resume");
  if (!c.skills?.length) missing.push("skills");
  if (!c.visa) missing.push("visa status");
  if (!c.location) missing.push("location");
  if (c.experience_years == null) missing.push("experience");
  if (!c.phone) missing.push("phone");
  return missing;
}

export default async function CandidateDashboard() {
  const user = await requireRole("candidate");
  const supabase = await createClient();

  const [{ data: me }, { data: apps }, { data: jobs }, pending] = await Promise.all([
    supabase.from("candidates").select("*").maybeSingle<Candidate>(),
    supabase.from("my_applications").select("job_id, title, status, last_update, rtr_status, submission_id")
      .order("last_update", { ascending: false }),
    supabase.from("job_board").select(BOARD_COLUMNS).order("created_at", { ascending: false }).limit(200).returns<BoardJob[]>(),
    getPendingApply(),
  ]);
  // Started applying from a shared job link but hasn't finished the profile yet.
  const pendingJob = pending ? await getPublicJob(pending.jobId) : null;

  const applications = apps ?? [];
  const appliedIds = new Set(applications.map((a) => a.job_id));
  const recommended = me
    ? (jobs ?? [])
        .filter((j) => !appliedIds.has(j.id))
        .map((j) => ({ job: j, score: matchScore(me, j) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
    : [];
  const missing = me ? missingFields(me) : [];
  const pendingRtr = applications.filter((a) => a.rtr_status === "pending" && a.submission_id && a.status === "Under Review").length;
  const active = applications.filter((a) => ["Submitted", "Interview"].includes(a.status)).length;

  return (
    <>
      <PageHeader title={`Hi, ${me?.first_name || user.fullName}`} description="Your job search at a glance." />

      {pending && pendingJob?.status === "open" && (
        // Plain <a>: the apply step has side effects and must never be prefetched.
        <a
          href={applyPath(pending)}
          className="mb-4 block rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950 hover:bg-blue-100"
        >
          <strong>Finish your application</strong> for {pendingJob.title}: complete your profile and we&apos;ll send it
          automatically →
        </a>
      )}

      {pendingRtr > 0 && (
        <Link
          href="/candidate/applications"
          className="mb-4 block rounded-lg bg-yellow-50 px-4 py-3 text-sm text-yellow-900 hover:bg-yellow-100"
        >
          <strong>Action needed:</strong> you have {pendingRtr} representation request{pendingRtr > 1 ? "s" : ""} waiting for
          your approval →
        </Link>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Applications" value={applications.length} />
        <StatCard label="Submitted / interviewing" value={active} />
        <StatCard label="Selected" value={applications.filter((a) => a.status === "Selected").length} />
        <StatCard label="Profile" value={missing.length ? `${6 - missing.length}/6 done` : "Complete"} />
      </div>

      {missing.length > 0 && (
        <div className="mb-6 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          Complete your profile so recruiters can market you. Missing: <strong>{missing.join(", ")}</strong>.{" "}
          <Link href="/candidate/profile" className="underline">
            Update profile
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-gray-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Recommended jobs</h2>
            <Link href="/candidate/jobs" className="text-sm text-blue-700 hover:underline">
              All jobs
            </Link>
          </div>
          <ul className="divide-y divide-gray-100 text-sm">
            {recommended.map(({ job, score }) => (
              <li key={job.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <Link href={`/candidate/jobs/${job.id}`} className="font-medium text-blue-700 hover:underline">
                    {job.title}
                  </Link>
                  <p className="text-xs text-gray-500">
                    {job.location || "Flexible"} · {WORK_MODE_LABEL[job.work_mode]}
                  </p>
                </div>
                {me?.skills?.length ? <MatchBadge score={score} /> : null}
              </li>
            ))}
            {recommended.length === 0 && (
              <li className="py-4 text-gray-500">No new jobs to recommend right now. We&apos;ll notify you when one matches.</li>
            )}
          </ul>
        </section>

        <section className="rounded-lg border border-gray-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Recent activity</h2>
            <Link href="/candidate/applications" className="text-sm text-blue-700 hover:underline">
              All applications
            </Link>
          </div>
          <ul className="divide-y divide-gray-100 text-sm">
            {applications.slice(0, 6).map((a) => (
              <li key={a.job_id} className="flex items-center justify-between gap-2 py-2">
                <span>{a.title}</span>
                <CandidateStatusBadge status={a.status} />
              </li>
            ))}
            {applications.length === 0 && <li className="py-4 text-gray-500">You haven&apos;t applied to any jobs yet.</li>}
          </ul>
        </section>
      </div>
    </>
  );
}
