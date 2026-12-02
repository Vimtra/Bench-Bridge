import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard } from "@/components/AppShell";
import { WeeklyBars } from "@/components/Charts";
import { JOB_STATUSES, formatRate } from "@/lib/constants";
import { isSent, loadPipeline, recruiterTotals, sentAt, startOfMonth, weekly } from "@/lib/stats";

export default async function AdminDashboard() {
  await requireRole("admin");
  const supabase = await createClient();

  // Admin RLS sees everything.
  const [{ data: recruiters }, { data: candidates }, { data: jobs }, pipeline] = await Promise.all([
    supabase.from("profiles").select("id, full_name, status").in("role", ["recruiter", "manager"]),
    supabase.from("candidates").select("owner_id, created_at").limit(50000),
    supabase.from("jobs").select("id, status, created_at, vendor_company_id, vendor_companies(name)").limit(50000)
      .returns<{ id: string; status: string; created_at: string; vendor_company_id: string; vendor_companies: { name: string } | null }[]>(),
    loadPipeline(),
  ]);
  const cands = candidates ?? [];
  const allJobs = jobs ?? [];
  const sent = pipeline.submissions.filter(isSent);
  const month = startOfMonth();

  // leaderboard (this month + all time)
  const monthTotals = recruiterTotals(pipeline, month);
  const allTotals = recruiterTotals(pipeline, null);
  const benchCount = new Map<string, number>();
  for (const c of cands) if (c.owner_id) benchCount.set(c.owner_id, (benchCount.get(c.owner_id) ?? 0) + 1);
  const board = (recruiters ?? [])
    .map((r) => ({
      ...r,
      bench: benchCount.get(r.id) ?? 0,
      month: monthTotals.get(r.id) ?? { submissions: 0, interviews: 0, placements: 0, margin: 0 },
      all: allTotals.get(r.id) ?? { submissions: 0, interviews: 0, placements: 0, margin: 0 },
    }))
    .sort((a, b) => b.month.placements - a.month.placements || b.month.submissions - a.month.submissions || b.all.placements - a.all.placements);

  // top vendors
  const jobVendor = new Map(allJobs.map((j) => [j.id, j.vendor_company_id]));
  const vendors = new Map<string, { name: string; jobs: number; open: number; submissions: number; placements: number }>();
  for (const j of allJobs) {
    const v = vendors.get(j.vendor_company_id) ?? { name: j.vendor_companies?.name ?? "—", jobs: 0, open: 0, submissions: 0, placements: 0 };
    v.jobs++;
    if (j.status === "open") v.open++;
    vendors.set(j.vendor_company_id, v);
  }
  const subJob = new Map(pipeline.submissions.map((s) => [s.id, s.job_id]));
  for (const s of sent) {
    const v = vendors.get(jobVendor.get(s.job_id) ?? "");
    if (v) v.submissions++;
  }
  for (const p of pipeline.placements) {
    const v = vendors.get(jobVendor.get(subJob.get(p.submission_id) ?? "") ?? "");
    if (v) v.placements++;
  }
  const topVendors = [...vendors.values()].sort((a, b) => b.placements - a.placements || b.submissions - a.submissions || b.jobs - a.jobs).slice(0, 10);

  const owned = cands.filter((c) => c.owner_id).length;
  const totalMargin = pipeline.placements.reduce((a, p) => a + Number(p.margin ?? 0), 0);

  return (
    <>
      <PageHeader title="Admin dashboard" description="Everything happening across BenchBridge." />

      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-6">
        <StatCard label="Candidates" value={cands.length} />
        <StatCard label="Owned / unclaimed" value={`${owned} / ${cands.length - owned}`} />
        <StatCard label="Recruiters" value={(recruiters ?? []).filter((r) => r.status === "active").length} />
        <StatCard label="Submissions sent" value={sent.length} />
        <StatCard label="Interviews" value={pipeline.interviews.length} />
        <StatCard label="Placements" value={pipeline.placements.length} />
      </div>
      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-5">
        {JOB_STATUSES.map((s) => (
          <Link key={s.value} href={`/admin/jobs?status=${s.value}`}>
            <StatCard label={`Jobs ${s.label.toLowerCase()}`} value={allJobs.filter((j) => j.status === s.value).length} />
          </Link>
        ))}
        <StatCard label="Total placement margin" value={formatRate(totalMargin)} />
      </div>

      <div className="mb-8 grid gap-4 md:grid-cols-3">
        <WeeklyBars title="New candidates / week" data={weekly(cands.map((c) => c.created_at))} />
        <WeeklyBars title="Submissions sent / week" data={weekly(sent.map(sentAt))} />
        <WeeklyBars title="Placements / week" data={weekly(pipeline.placements.map((p) => p.created_at))} />
      </div>

      <section className="mb-8">
        <h2 className="mb-1 font-semibold">Recruiter leaderboard</h2>
        <p className="mb-3 text-xs text-gray-500">This month (all time in grey). Sorted by placements, then submissions.</p>
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-4 py-2 font-medium">Recruiter</th>
                <th className="px-4 py-2 text-right font-medium">Bench</th>
                <th className="px-4 py-2 text-right font-medium">Submissions</th>
                <th className="px-4 py-2 text-right font-medium">Interviews</th>
                <th className="px-4 py-2 text-right font-medium">Placements</th>
                <th className="px-4 py-2 text-right font-medium">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {board.map((r, i) => (
                <tr key={r.id} className={r.status === "blocked" ? "text-gray-400" : ""}>
                  <td className="px-4 py-2">{i + 1}</td>
                  <td className="px-4 py-2">{r.full_name || "—"}{r.status === "blocked" && " (blocked)"}</td>
                  <td className="px-4 py-2 text-right">{r.bench}</td>
                  {(["submissions", "interviews", "placements"] as const).map((k) => (
                    <td key={k} className="px-4 py-2 text-right">
                      {r.month[k]} <span className="text-xs text-gray-400">/ {r.all[k]}</span>
                    </td>
                  ))}
                  <td className="px-4 py-2 text-right">
                    {formatRate(r.month.margin)} <span className="text-xs text-gray-400">/ {formatRate(r.all.margin)}</span>
                  </td>
                </tr>
              ))}
              {board.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-gray-500">No recruiters yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Top vendors</h2>
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-4 py-2 font-medium">Vendor</th>
                <th className="px-4 py-2 text-right font-medium">Jobs</th>
                <th className="px-4 py-2 text-right font-medium">Open</th>
                <th className="px-4 py-2 text-right font-medium">Submissions</th>
                <th className="px-4 py-2 text-right font-medium">Placements</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {topVendors.map((v) => (
                <tr key={v.name + v.jobs}>
                  <td className="px-4 py-2">{v.name}</td>
                  <td className="px-4 py-2 text-right">{v.jobs}</td>
                  <td className="px-4 py-2 text-right">{v.open}</td>
                  <td className="px-4 py-2 text-right">{v.submissions}</td>
                  <td className="px-4 py-2 text-right">{v.placements}</td>
                </tr>
              ))}
              {topVendors.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-500">No vendor jobs yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
