import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatCard } from "@/components/AppShell";
import { RemindersList } from "@/components/notes/RemindersList";
import { recruiterTotals, loadPipeline, startOfMonth, startOfWeek } from "@/lib/stats";
import { formatRate } from "@/lib/constants";

type InterviewRow = {
  id: string;
  round: number;
  scheduled_at: string;
  mode: string | null;
  submissions: {
    id: string;
    candidates: { first_name: string; last_name: string } | null;
    jobs: { title: string } | null;
  } | null;
};

export default async function RecruiterDashboard() {
  const user = await requireRole("recruiter");
  const supabase = await createClient();
  const head = { count: "exact", head: true } as const;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today.getTime() + 86400000);
  const weekEnd = new Date(startOfWeek().getTime() + 7 * 86400000);

  // RLS: candidates = owned, submissions/interviews = own, applications = own candidates'.
  const [bench, unclaimed, newApps, rtrWaiting, ready, active, upcoming, pipeline] = await Promise.all([
    supabase.from("candidates").select("*", head),
    supabase.from("unclaimed_candidates").select("*", head),
    supabase.from("applications").select("*", head).eq("status", "applied"),
    supabase.from("submissions").select("*", head).eq("status", "rtr_pending").eq("rtr_status", "pending"),
    supabase.from("submissions").select("*", head).eq("status", "rtr_pending").in("rtr_status", ["accepted", "uploaded"]),
    supabase.from("submissions").select("*", head).in("status", ["submitted", "interview"]),
    supabase
      .from("interviews")
      .select("id, round, scheduled_at, mode, submissions(id, candidates(first_name, last_name), jobs(title))")
      .gte("scheduled_at", today.toISOString())
      .lt("scheduled_at", weekEnd.toISOString())
      .order("scheduled_at")
      .limit(50)
      .returns<InterviewRow[]>(),
    loadPipeline(),
  ]);

  const interviews = upcoming.data ?? [];
  const todays = interviews.filter((i) => new Date(i.scheduled_at) < tomorrow);
  const zero = { submissions: 0, interviews: 0, placements: 0, margin: 0 };
  const week = recruiterTotals(pipeline, startOfWeek()).get(user.id) ?? zero;
  const month = recruiterTotals(pipeline, startOfMonth()).get(user.id) ?? zero;

  const tile = (href: string, label: string, value: number, highlight = false) => (
    <Link href={href} className={highlight && value > 0 ? "rounded-lg ring-2 ring-amber-400" : ""}>
      <StatCard label={label} value={value} />
    </Link>
  );

  return (
    <>
      <PageHeader title={`Welcome, ${user.fullName || "recruiter"}`} description="Your bench and pipeline today." />

      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        {tile("/recruiter/candidates", "My bench", bench.count ?? 0)}
        {user.role === "manager" && tile("/recruiter/unclaimed", "Unclaimed queue", unclaimed.count ?? 0, true)}
        {tile("/recruiter/applications", "New applications", newApps.count ?? 0, true)}
        {tile("/recruiter/submissions?show=active", "Active submissions", active.count ?? 0)}
      </div>
      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {tile("/recruiter/submissions?show=ready", "RTR accepted, ready to send", ready.count ?? 0, true)}
        {tile("/recruiter/submissions?show=rtr", "Waiting on candidate RTR", rtrWaiting.count ?? 0)}
        <StatCard label="Interviews today" value={todays.length} />
        <StatCard label="Interviews this week" value={interviews.length} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-gray-200 bg-white p-4 lg:col-span-2">
          <h2 className="mb-2 font-semibold">Upcoming interviews (this week)</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {interviews.map((i) => {
              const at = new Date(i.scheduled_at);
              const isToday = at < tomorrow;
              const c = i.submissions?.candidates;
              return (
                <li key={i.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <Link href={`/recruiter/submissions/${i.submissions?.id}`} className="hover:underline">
                    <strong>{c ? `${c.first_name} ${c.last_name}`.trim() : "—"}</strong> · {i.submissions?.jobs?.title ?? "—"} · round {i.round}
                    {i.mode ? ` · ${i.mode}` : ""}
                  </Link>
                  <span className={isToday ? "font-medium text-red-600" : "text-gray-500"}>
                    {isToday ? "Today " : at.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + " "}
                    {at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                  </span>
                </li>
              );
            })}
            {interviews.length === 0 && <li className="py-2 text-gray-500">No interviews scheduled this week.</li>}
          </ul>

          <h2 className="mt-6 mb-2 font-semibold">My numbers</h2>
          <table className="min-w-full text-sm">
            <thead className="text-left text-gray-500">
              <tr>
                <th className="py-1 font-medium" />
                <th className="py-1 text-right font-medium">Submissions</th>
                <th className="py-1 text-right font-medium">Interviews</th>
                <th className="py-1 text-right font-medium">Placements</th>
                <th className="py-1 text-right font-medium">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {[
                ["This week", week],
                ["This month", month],
              ].map(([label, t]) => {
                const v = t as typeof zero;
                return (
                  <tr key={label as string}>
                    <td className="py-1.5">{label as string}</td>
                    <td className="py-1.5 text-right">{v.submissions}</td>
                    <td className="py-1.5 text-right">{v.interviews}</td>
                    <td className="py-1.5 text-right">{v.placements}</td>
                    <td className="py-1.5 text-right">{formatRate(v.margin)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Link href="/recruiter/stats" className="mt-2 inline-block text-sm text-blue-700 hover:underline">
            All stats →
          </Link>
        </section>
        <RemindersList />
      </div>
    </>
  );
}
