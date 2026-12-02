import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { JOB_STATUS_LABEL, WORK_MODE_LABEL, formatRate, type JobStatus, type WorkMode } from "@/lib/constants";
import { matchBreakdown, matchScore } from "@/lib/match";
import { getSettings } from "@/lib/settings";
import { fullName, type Candidate } from "@/lib/candidates";
import { PageHeader } from "@/components/AppShell";
import { Tags } from "@/components/JobBadges";
import { MatchBadge } from "@/components/candidate/MatchBadge";
import { SubmissionForm } from "./SubmissionForm";
import { AutoSubmitSelect } from "./AutoSubmitSelect";

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{children}</p>;
}

type JobRow = {
  id: string;
  title: string;
  end_client: string | null;
  location: string | null;
  work_mode: WorkMode;
  skills: string[];
  visa_allowed: string[];
  employment_types: string[];
  experience_min: number | null;
  max_bill_rate: number | null;
  candidate_pay_rate: number | null;
  contact_email: string | null;
  vendor_companies: { name: string } | null;
};
type Conflict = { submission_id: string; job_title: string; vendor_name: string; end_client: string; submitted_at: string; status: string };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function NewSubmissionPage({ searchParams }: Props) {
  await requireRole("recruiter");
  const sp = await searchParams;
  const candidateId = str(sp.candidate);
  const jobId = str(sp.job);
  const applicationId = str(sp.application) || null;

  const supabase = await createClient();
  const [{ data: bench }, { data: jobs }] = await Promise.all([
    supabase.from("candidates").select("*").order("first_name").limit(2000).returns<Candidate[]>(),
    supabase
      .from("jobs")
      .select("id, title, end_client, location, work_mode, skills, visa_allowed, employment_types, experience_min, max_bill_rate, candidate_pay_rate, contact_email, vendor_companies(name)")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(1000)
      .returns<JobRow[]>(),
  ]);
  const candidate = (bench ?? []).find((c) => c.id === candidateId) ?? null;
  const job = (jobs ?? []).find((j) => j.id === jobId) ?? null;

  // Explain why nothing can be picked: only Open jobs take submissions.
  const [{ data: notOpenJob }, { data: pausedJobs }] = await Promise.all([
    jobId && !job
      ? supabase.from("jobs").select("title, status").eq("id", jobId).maybeSingle<{ title: string; status: string }>()
      : Promise.resolve({ data: null }),
    (jobs ?? []).length === 0
      ? supabase.from("jobs").select("title, status").neq("status", "open").order("updated_at", { ascending: false }).limit(5)
      : Promise.resolve({ data: null }),
  ]);
  const sortedJobs = candidate
    ? [...(jobs ?? [])].sort((a, b) => matchScore(candidate, b) - matchScore(candidate, a))
    : (jobs ?? []);

  let conflicts: Conflict[] = [];
  let existing: { id: string; status: string } | null = null;
  if (candidate && job) {
    const settings = await getSettings();
    const [{ data: conf }, { data: ex }] = await Promise.all([
      supabase.rpc("client_conflicts", { p_candidate: candidate.id, p_job: job.id, p_days: settings.duplicate_client_window_days }),
      supabase
        .from("submissions")
        .select("id, status")
        .eq("candidate_id", candidate.id)
        .eq("job_id", job.id)
        .not("status", "in", "(rtr_declined,withdrawn)")
        .maybeSingle(),
    ]);
    conflicts = (conf ?? []) as Conflict[];
    existing = ex;
  }
  const match = candidate && job ? matchBreakdown(candidate, job) : null;

  return (
    <>
      <Link href="/recruiter/submissions" className="text-sm text-blue-700 hover:underline">
        ← Submissions
      </Link>
      <div className="mt-4">
        <PageHeader title="New submission" description="Pick a candidate from your bench and an open job, set rates, then request RTR." />
      </div>

      <form className="mb-6 grid gap-3 rounded-lg border border-gray-200 bg-white p-5 md:grid-cols-[1fr_1fr_auto]" action="/recruiter/submissions/new">
        {applicationId && <input type="hidden" name="application" value={applicationId} />}
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Candidate (my bench)</span>
          <AutoSubmitSelect name="candidate" defaultValue={candidateId} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
            <option value="">{(bench ?? []).length ? "— Choose —" : "Your bench is empty"}</option>
            {(bench ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {fullName(c)}
                {c.primary_skill ? ` — ${c.primary_skill}` : ""}
                {c.resume_path ? "" : " (no resume)"}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Open job{candidate ? " (best match first)" : ""}</span>
          <AutoSubmitSelect name="job" defaultValue={job ? jobId : ""} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
            <option value="">{sortedJobs.length ? "— Choose —" : "No open jobs"}</option>
            {sortedJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {candidate ? `${matchScore(candidate, j)}% · ` : ""}
                {j.title} — {j.vendor_companies?.name}
                {j.end_client ? ` (${j.end_client})` : ""}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <button className="self-end rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm hover:bg-gray-50">Continue</button>
      </form>

      {notOpenJob && (
        <Notice>
          <strong>{notOpenJob.title}</strong> is {JOB_STATUS_LABEL[notOpenJob.status as JobStatus] ?? notOpenJob.status}, so it
          can&apos;t take submissions. Only <strong>Open</strong> jobs can. Ask the vendor or an admin to reopen it.
        </Notice>
      )}
      {sortedJobs.length === 0 && !notOpenJob && (
        <Notice>
          There are no open jobs right now. Submissions can only go to <strong>Open</strong> jobs.
          {(pausedJobs ?? []).length > 0 && (
            <>
              {" "}
              Not open:{" "}
              {(pausedJobs ?? [])
                .map((j) => `${j.title} (${JOB_STATUS_LABEL[j.status as JobStatus] ?? j.status})`)
                .join(", ")}
              . Ask the vendor or an admin to reopen a job.
            </>
          )}
        </Notice>
      )}
      {sortedJobs.length > 0 && !notOpenJob && (!candidate || !job) && (
        <p className="mb-6 text-sm text-gray-600">
          {!candidate ? "Pick a candidate from your bench" : "Now pick a job"} to see the match and set rates.
        </p>
      )}

      {candidate && job && match && (
        <>
          <div className="mb-6 grid gap-4 md:grid-cols-2">
            <section className="rounded-lg border border-gray-200 bg-white p-5 text-sm">
              <h2 className="mb-1 font-semibold">{fullName(candidate)}</h2>
              <p className="text-gray-600">
                {[candidate.primary_skill, candidate.experience_years != null ? `${candidate.experience_years} yrs` : null, candidate.visa, candidate.location]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="mt-1">Expected: {formatRate(candidate.expected_rate)}</p>
              {!candidate.resume_path && <p className="mt-2 text-red-600">No resume. Upload one on the candidate page first.</p>}
            </section>
            <section className="rounded-lg border border-gray-200 bg-white p-5 text-sm">
              <div className="flex items-start justify-between gap-2">
                <h2 className="mb-1 font-semibold">{job.title}</h2>
                <MatchBadge score={match.score} />
              </div>
              <p className="text-gray-600">
                {job.vendor_companies?.name} · client {job.end_client || "—"} · {job.location || "—"} · {WORK_MODE_LABEL[job.work_mode]}
              </p>
              <p className="mt-1">
                Max bill {formatRate(job.max_bill_rate)} · Advertised pay {formatRate(job.candidate_pay_rate)}
              </p>
              {match.missingSkills.length > 0 && (
                <div className="mt-2">
                  <span className="text-gray-500">Missing skills: </span>
                  <Tags items={match.missingSkills} />
                </div>
              )}
            </section>
          </div>

          {existing ? (
            <p className="rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
              Already submitted to this job.{" "}
              <Link href={`/recruiter/submissions/${existing.id}`} className="underline">
                Open the submission
              </Link>
              .
            </p>
          ) : (
            <>
              {conflicts.length > 0 && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <p className="font-medium">Warning: recently submitted to the same end client ({job.end_client})</p>
                  <ul className="mt-1 list-inside list-disc">
                    {conflicts.map((c) => (
                      <li key={c.submission_id}>
                        {c.job_title} via {c.vendor_name} on {new Date(c.submitted_at).toLocaleDateString()} ({c.status})
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1">Vendors often post the same client role. Submitting twice can disqualify the candidate.</p>
                </div>
              )}
              <SubmissionForm
                candidateId={candidate.id}
                jobId={job.id}
                applicationId={applicationId}
                defaultPay={candidate.expected_rate ?? job.candidate_pay_rate}
                defaultBill={job.max_bill_rate}
                maxBill={job.max_bill_rate}
                needsOverride={conflicts.length > 0}
                hasLogin={Boolean(candidate.user_id)}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
