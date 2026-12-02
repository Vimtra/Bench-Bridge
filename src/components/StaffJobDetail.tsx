import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { getJobCounts, ZERO_COUNTS, type Job } from "@/lib/jobs";
import { WORK_MODE_LABEL, formatRate } from "@/lib/constants";
import { matchBreakdown } from "@/lib/match";
import { JobStatusBadge, Tags } from "@/components/JobBadges";
import { StatCard } from "@/components/AppShell";
import { Notes } from "@/components/notes/Notes";
import { ShareJobLink } from "@/components/ShareJobLink";
import { siteUrl } from "@/lib/env";
import { maskJobText } from "@/lib/job-board";

type JobWithVendor = Job & { vendor_companies: { name: string; website: string | null } | null };

/** Full job details for staff (admin + recruiters; RLS lets both read every job). */
export async function StaffJobDetail({
  jobId,
  basePath,
  payRateSlot,
  showSuggestions,
  editHref,
}: {
  jobId: string;
  /** "/admin/jobs" or "/recruiter/jobs" */
  basePath: string;
  payRateSlot?: ReactNode;
  showSuggestions: boolean;
  editHref?: string;
}) {
  const supabase = await createClient();
  const viewer = await getCurrentUser();
  // Recruiters/managers share links tagged with their id: unowned applicants become theirs.
  const shareRef = viewer && (viewer.role === "recruiter" || viewer.role === "manager") ? `?ref=${viewer.id}` : "";
  const { data: job } = await supabase
    .from("jobs")
    .select("*, vendor_companies(name, website)")
    .eq("id", jobId)
    .maybeSingle<JobWithVendor>();
  if (!job) notFound();
  const counts = (await getJobCounts()).get(job.id) ?? ZERO_COUNTS;

  const item = (label: string, value: ReactNode) => (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-sm">{value || "—"}</dd>
    </div>
  );

  return (
    <>
      <Link href={basePath} className="text-sm text-blue-700 hover:underline">
        ← All jobs
      </Link>
      <div className="mt-3 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{job.title}</h1>
          <p className="text-sm text-gray-600">
            {job.vendor_companies?.name ?? "—"} · end client <strong>{job.end_client || "—"}</strong> · posted{" "}
            {new Date(job.created_at).toLocaleDateString()}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <JobStatusBadge status={job.status} />
          {editHref && (
            <Link href={editHref} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">
              Edit job / status
            </Link>
          )}
        </div>
      </div>

      <ShareJobLink url={`${siteUrl()}/jobs/${job.id}${shareRef}`}
        personal={Boolean(shareRef)} title={maskJobText(job.title, job.end_client, job.vendor_companies?.name)} open={job.status === "open"} />

      <div className="mb-6 grid grid-cols-3 gap-4">
        <StatCard label="Submitted" value={counts.submitted} />
        <StatCard label="Interviewing" value={counts.interviewing} />
        <StatCard label="Selected" value={`${counts.selected} / ${job.positions}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-gray-200 bg-white p-4">
            <dl className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3">
              {item("Location", `${job.location || "—"} · ${WORK_MODE_LABEL[job.work_mode]}`)}
              {item("Employment types", job.employment_types.join(", "))}
              {item("Visa accepted", job.visa_allowed.join(", ") || "Any")}
              {item("Min experience", job.experience_min != null ? `${job.experience_min} yrs` : null)}
              {item("Duration", job.duration)}
              {item("Positions", job.positions)}
              {item("Max bill rate", formatRate(job.max_bill_rate))}
              {item("Candidate pay rate", payRateSlot ?? formatRate(job.candidate_pay_rate))}
              {item("Submit to", job.contact_email)}
            </dl>
            <div className="mb-3">
              <p className="mb-1 text-xs text-gray-500">Skills</p>
              <Tags items={job.skills} />
            </div>
            <p className="mb-1 text-xs text-gray-500">Description</p>
            <p className="whitespace-pre-wrap text-sm">{job.description || "—"}</p>
          </section>
          {showSuggestions && <SuggestedCandidates job={job} />}
        </div>
        <div>
          <Notes entityType="job" entityId={job.id} path={`${basePath}/${job.id}`} />
        </div>
      </div>
    </>
  );
}

/** Recruiter's own bench ranked by match score (RLS: candidates = owned only). */
async function SuggestedCandidates({ job }: { job: Job }) {
  const supabase = await createClient();
  const [{ data: bench }, { data: subs }] = await Promise.all([
    supabase
      .from("candidates")
      .select("id, first_name, last_name, skills, primary_skill, visa, work_types, location, willing_to_relocate, experience_years, expected_rate, available_from")
      .limit(2000),
    supabase.from("submissions").select("candidate_id, status").eq("job_id", job.id),
  ]);
  const submitted = new Map((subs ?? []).map((s) => [s.candidate_id, s.status]));
  const ranked = (bench ?? [])
    .map((c) => ({ c, m: matchBreakdown(c, job) }))
    .sort((a, b) => b.m.score - a.m.score)
    .slice(0, 15);

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="mb-1 font-semibold">Suggested from my bench</h2>
      <p className="mb-3 text-xs text-gray-500">
        Match score: skills 60%, visa 15%, employment type 10%, location 10%, experience 5%.
      </p>
      <table className="min-w-full text-sm">
        <thead className="text-left text-gray-500">
          <tr>
            <th className="py-1 font-medium">Score</th>
            <th className="py-1 font-medium">Candidate</th>
            <th className="py-1 font-medium">Matched / missing skills</th>
            <th className="py-1 font-medium">Visa · exp · rate</th>
            <th className="py-1" />
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {ranked.map(({ c, m }) => {
            const status = submitted.get(c.id);
            return (
              <tr key={c.id} className="align-top">
                <td className="py-2">
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-semibold ${m.score >= 75 ? "bg-green-100 text-green-800" : m.score >= 50 ? "bg-yellow-100 text-yellow-800" : "bg-gray-100 text-gray-700"}`}
                  >
                    {m.score}
                  </span>
                </td>
                <td className="py-2">
                  <Link href={`/recruiter/candidates/${c.id}`} className="text-blue-700 hover:underline">
                    {`${c.first_name} ${c.last_name}`.trim() || "(no name)"}
                  </Link>
                  <div className="text-xs text-gray-500">{c.location ?? ""}</div>
                </td>
                <td className="max-w-xs py-2 text-xs">
                  <span className="text-green-700">{m.matchedSkills.join(", ") || "—"}</span>
                  {m.missingSkills.length > 0 && <div className="text-gray-400">missing: {m.missingSkills.join(", ")}</div>}
                </td>
                <td className="py-2 text-xs">
                  {c.visa ?? "—"} · {c.experience_years ?? "—"} yrs · {formatRate(c.expected_rate)}
                </td>
                <td className="py-2 text-right whitespace-nowrap">
                  {status ? (
                    <span className="text-xs text-gray-500">{status.replace("_", " ")}</span>
                  ) : job.status === "open" ? (
                    <Link
                      href={`/recruiter/submissions/new?candidate=${c.id}&job=${job.id}`}
                      className="rounded border border-blue-700 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50"
                    >
                      Submit
                    </Link>
                  ) : null}
                </td>
              </tr>
            );
          })}
          {ranked.length === 0 && (
            <tr>
              <td colSpan={5} className="py-3 text-gray-500">
                Your bench is empty. Claim or add candidates first.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
