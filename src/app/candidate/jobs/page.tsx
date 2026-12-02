import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BOARD_COLUMNS, ilikeTerm, type BoardJob } from "@/lib/job-board";
import { WORK_MODES, WORK_MODE_LABEL, formatRate } from "@/lib/constants";
import { matchScore } from "@/lib/match";
import type { Candidate } from "@/lib/candidates";
import { PageHeader } from "@/components/AppShell";
import { Tags } from "@/components/JobBadges";
import { MatchBadge } from "@/components/candidate/MatchBadge";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CandidateJobsPage({ searchParams }: Props) {
  await requireRole("candidate");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const mode = WORK_MODES.some((m) => m.value === params.mode) ? String(params.mode) : "";
  const sort = params.sort === "new" ? "new" : "match";

  const supabase = await createClient();
  let query = supabase.from("job_board").select(BOARD_COLUMNS).order("created_at", { ascending: false }).limit(300);
  if (q) query = query.or(`title.ilike.${ilikeTerm(q)},description.ilike.${ilikeTerm(q)},location.ilike.${ilikeTerm(q)}`);
  if (mode) query = query.eq("work_mode", mode);

  const [{ data: jobs }, { data: me }, { data: apps }] = await Promise.all([
    query.returns<BoardJob[]>(),
    supabase.from("candidates").select("*").maybeSingle<Candidate>(),
    supabase.from("my_applications").select("job_id, status"),
  ]);

  const appliedStatus = new Map((apps ?? []).map((a) => [a.job_id as string, a.status as string]));
  const rows = (jobs ?? []).map((j) => ({ job: j, score: me ? matchScore(me, j) : 0 }));
  if (sort === "match") rows.sort((a, b) => b.score - a.score);

  return (
    <>
      <PageHeader title="Jobs" description="Open roles our recruiters are working on. Apply and your recruiter takes it from there." />
      {params.error === "closed" && (
        <p className="mb-4 rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900">That job is no longer open.</p>
      )}

      <form className="mb-4 flex flex-wrap items-end gap-2" action="/candidate/jobs">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search title, skill, location…"
          className="w-64 rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <select name="mode" defaultValue={mode} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
          <option value="">Any work mode</option>
          {WORK_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <select name="sort" defaultValue={sort} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
          <option value="match">Best match</option>
          <option value="new">Newest</option>
        </select>
        <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Search</button>
      </form>

      {!me?.skills?.length && (
        <p className="mb-4 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
          Add your skills on your{" "}
          <Link href="/candidate/profile" className="underline">
            profile
          </Link>{" "}
          to see how well each job matches you.
        </p>
      )}

      <ul className="space-y-3">
        {rows.map(({ job, score }) => (
          <li key={job.id} className="rounded-lg border border-gray-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link href={`/candidate/jobs/${job.id}`} className="font-semibold text-blue-700 hover:underline">
                  {job.title}
                </Link>
                <p className="text-sm text-gray-600">
                  {job.location || "Location flexible"} · {WORK_MODE_LABEL[job.work_mode]}
                  {job.duration ? ` · ${job.duration}` : ""}
                  {job.candidate_pay_rate ? ` · ${formatRate(job.candidate_pay_rate)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {appliedStatus.has(job.id) && (
                  <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800">{appliedStatus.get(job.id)}</span>
                )}
                {me?.skills?.length ? <MatchBadge score={score} /> : null}
              </div>
            </div>
            <div className="mt-2">
              <Tags items={job.skills.slice(0, 12)} />
            </div>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="rounded-lg border border-dashed border-gray-300 bg-white py-10 text-center text-sm text-gray-600">
            {q || mode ? (
              <>
                No open jobs match your search.{" "}
                <Link href="/candidate/jobs" className="text-blue-700 hover:underline">
                  Show all jobs
                </Link>
              </>
            ) : (
              <>
                <p className="font-medium text-gray-800">There are no open jobs right now.</p>
                <p className="mt-1">
                  You&apos;ll get a notification when a new job that matches your skills is posted. Keep your{" "}
                  <Link href="/candidate/profile" className="text-blue-700 hover:underline">
                    profile
                  </Link>{" "}
                  up to date.
                </p>
              </>
            )}
          </li>
        )}
      </ul>
    </>
  );
}
