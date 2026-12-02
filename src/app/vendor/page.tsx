import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getJobCounts, ZERO_COUNTS, type Job } from "@/lib/jobs";
import { JOB_STATUSES, WORK_MODE_LABEL, type JobStatus } from "@/lib/constants";
import { PageHeader, StatCard } from "@/components/AppShell";
import { JobStatusBadge } from "@/components/JobBadges";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function VendorDashboard({ searchParams }: Props) {
  await requireRole("vendor");
  const { status } = await searchParams;
  const statusFilter = JOB_STATUSES.some((s) => s.value === status) ? (status as JobStatus) : null;

  const supabase = await createClient();
  // RLS limits both queries to the vendor's own company.
  const [{ data: company }, { data: jobs }, counts] = await Promise.all([
    supabase.from("vendor_companies").select("name").maybeSingle(),
    supabase
      .from("jobs")
      .select("id, title, location, work_mode, positions, status, created_at")
      .order("created_at", { ascending: false })
      .returns<Pick<Job, "id" | "title" | "location" | "work_mode" | "positions" | "status" | "created_at">[]>(),
    getJobCounts(),
  ]);

  const all = jobs ?? [];
  const byStatus = (s: JobStatus) => all.filter((j) => j.status === s).length;
  const shown = statusFilter ? all.filter((j) => j.status === statusFilter) : all;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title={company?.name ?? "My jobs"} description="Your job requirements and how they're being filled." />
        <Link href="/vendor/jobs/new" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          + Post a job
        </Link>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Open" value={byStatus("open")} />
        <StatCard label="On hold" value={byStatus("on_hold")} />
        <StatCard label="Filled" value={byStatus("filled")} />
        <StatCard label="Closed" value={byStatus("closed")} />
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <FilterLink href="/vendor" active={!statusFilter} label={`All (${all.length})`} />
        {JOB_STATUSES.map((s) => (
          <FilterLink key={s.value} href={`/vendor?status=${s.value}`} active={statusFilter === s.value} label={s.label} />
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Job</th>
              <th className="px-4 py-2 font-medium">Location</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 text-right font-medium">Submitted</th>
              <th className="px-4 py-2 text-right font-medium">Interviewing</th>
              <th className="px-4 py-2 text-right font-medium">Selected</th>
              <th className="px-4 py-2 font-medium">Posted</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((j) => {
              const c = counts.get(j.id) ?? ZERO_COUNTS;
              return (
                <tr key={j.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2">
                    <Link href={`/vendor/jobs/${j.id}`} className="font-medium text-blue-700 hover:underline">
                      {j.title}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    {j.location || "—"} · {WORK_MODE_LABEL[j.work_mode]}
                  </td>
                  <td className="px-4 py-2">
                    <JobStatusBadge status={j.status} />
                  </td>
                  <td className="px-4 py-2 text-right">{c.submitted}</td>
                  <td className="px-4 py-2 text-right">{c.interviewing}</td>
                  <td className="px-4 py-2 text-right">
                    {c.selected} / {j.positions}
                  </td>
                  <td className="px-4 py-2">{new Date(j.created_at).toLocaleDateString()}</td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                  {all.length === 0 ? (
                    <>
                      No jobs yet.{" "}
                      <Link href="/vendor/jobs/new" className="text-blue-700 hover:underline">
                        Post your first job
                      </Link>
                      .
                    </>
                  ) : (
                    "No jobs with this status."
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`rounded-full border px-3 py-1 ${
        active ? "border-blue-700 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700"
      }`}
    >
      {label}
    </Link>
  );
}
