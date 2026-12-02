import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard } from "@/components/AppShell";
import { WeeklyBars } from "@/components/Charts";
import { formatRate } from "@/lib/constants";
import { isSent, loadPipeline, recruiterTotals, sentAt, startOfMonth, startOfWeek, weekly } from "@/lib/stats";

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export default async function RecruiterStatsPage() {
  const user = await requireRole("recruiter");
  const supabase = await createClient();
  // RLS: only this recruiter's submissions/interviews/placements and owned candidates.
  const [pipeline, { count: bench }] = await Promise.all([
    loadPipeline(),
    supabase.from("candidates").select("*", { count: "exact", head: true }),
  ]);
  const zero = { submissions: 0, interviews: 0, placements: 0, margin: 0 };
  const periods = [
    { label: "This week", t: recruiterTotals(pipeline, startOfWeek()).get(user.id) ?? zero },
    { label: "This month", t: recruiterTotals(pipeline, startOfMonth()).get(user.id) ?? zero },
    { label: "All time", t: recruiterTotals(pipeline, null).get(user.id) ?? zero },
  ];
  const sent = pipeline.submissions.filter(isSent);
  const pending = pipeline.submissions.filter((s) => s.status === "rtr_pending").length;
  const all = periods[2].t;

  return (
    <>
      <PageHeader title="My stats" description="Your submissions, interviews and placements." />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Bench" value={bench ?? 0} />
        <StatCard label="RTR pending" value={pending} />
        <StatCard label="Interview rate (all time)" value={pct(all.interviews ? new Set(pipeline.interviews.map((i) => i.submission_id)).size : 0, sent.length)} />
        <StatCard label="Placement rate (all time)" value={pct(all.placements, sent.length)} />
      </div>

      <div className="mb-6 overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Period</th>
              <th className="px-4 py-2 text-right font-medium">Submissions sent</th>
              <th className="px-4 py-2 text-right font-medium">Interviews</th>
              <th className="px-4 py-2 text-right font-medium">Placements</th>
              <th className="px-4 py-2 text-right font-medium">Placement margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {periods.map((p) => (
              <tr key={p.label}>
                <td className="px-4 py-2 font-medium">{p.label}</td>
                <td className="px-4 py-2 text-right">{p.t.submissions}</td>
                <td className="px-4 py-2 text-right">{p.t.interviews}</td>
                <td className="px-4 py-2 text-right">{p.t.placements}</td>
                <td className="px-4 py-2 text-right">{formatRate(p.t.margin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <WeeklyBars title="Submissions / week" data={weekly(sent.map(sentAt))} />
        <WeeklyBars title="Interviews / week" data={weekly(pipeline.interviews.map((i) => i.scheduled_at ?? i.created_at))} />
        <WeeklyBars title="Placements / week" data={weekly(pipeline.placements.map((p) => p.created_at))} />
      </div>
    </>
  );
}
