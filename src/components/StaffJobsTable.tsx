import Link from "next/link";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { getJobCounts, ZERO_COUNTS, type Job } from "@/lib/jobs";
import { JOB_STATUSES, WORK_MODE_LABEL, formatRate, type JobStatus } from "@/lib/constants";
import { JobStatusBadge, Tags } from "@/components/JobBadges";

export type StaffJob = Pick<
  Job,
  | "id"
  | "title"
  | "end_client"
  | "skills"
  | "location"
  | "work_mode"
  | "employment_types"
  | "positions"
  | "max_bill_rate"
  | "candidate_pay_rate"
  | "contact_email"
  | "status"
  | "created_at"
> & { vendor_companies: { name: string } | null };

/** All jobs with vendor + counts, for admin and recruiters (RLS: staff see every job). */
export async function loadStaffJobs(status: JobStatus | null, search = "") {
  const supabase = await createClient();
  let query = supabase
    .from("jobs")
    .select(
      "id, title, end_client, skills, location, work_mode, employment_types, positions, max_bill_rate, candidate_pay_rate, contact_email, status, created_at, vendor_companies(name)",
    )
    .order("created_at", { ascending: false })
    .limit(500);
  if (status) query = query.eq("status", status);
  const q = search.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  if (q) query = query.or(`title.ilike.*${q}*,end_client.ilike.*${q}*,location.ilike.*${q}*,description.ilike.*${q}*`);
  const [{ data, error }, counts] = await Promise.all([query.returns<StaffJob[]>(), getJobCounts()]);
  if (error) console.error("loadStaffJobs failed", error.message);
  return { jobs: data ?? [], counts, error: Boolean(error) };
}

export function parseStatus(v: string | string[] | undefined): JobStatus | null {
  return JOB_STATUSES.some((s) => s.value === v) ? (v as JobStatus) : null;
}

export function StatusFilter({ base, active, search = "" }: { base: string; active: JobStatus | null; search?: string }) {
  const pill = (on: boolean) =>
    `rounded-full border px-3 py-1 ${on ? "border-blue-700 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700"}`;
  return (
    <div className="mb-3 flex flex-wrap gap-2 text-sm">
      <Link href={search ? `${base}?q=${encodeURIComponent(search)}` : base} className={pill(!active)}>
        All
      </Link>
      {JOB_STATUSES.map((s) => (
        <Link
          key={s.value}
          href={`${base}?status=${s.value}${search ? `&q=${encodeURIComponent(search)}` : ""}`}
          className={pill(active === s.value)}
        >
          {s.label}
        </Link>
      ))}
      <form action={base} className="ml-auto flex gap-2">
        {active && <input type="hidden" name="status" value={active} />}
        <input
          name="q"
          defaultValue={search}
          placeholder="Search title, client, location, description"
          className="w-72 rounded-lg border border-gray-300 px-3 py-1"
        />
        <button className="rounded-lg border border-gray-300 bg-white px-3 py-1">Search</button>
      </form>
    </div>
  );
}

export function StaffJobsTable({
  jobs,
  counts,
  payRateCell,
  detailBase,
}: {
  jobs: StaffJob[];
  counts: Awaited<ReturnType<typeof getJobCounts>>;
  /** Admin passes an editor; recruiters just see the value. */
  payRateCell?: (job: StaffJob) => ReactNode;
  /** e.g. "/admin/jobs" → titles link to /admin/jobs/[id] */
  detailBase: string;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-50 text-left text-gray-600">
          <tr>
            <th className="px-4 py-2 font-medium">Job</th>
            <th className="px-4 py-2 font-medium">Vendor / end client</th>
            <th className="px-4 py-2 font-medium">Skills</th>
            <th className="px-4 py-2 font-medium">Location</th>
            <th className="px-4 py-2 font-medium">Max bill</th>
            <th className="px-4 py-2 font-medium">Candidate pay</th>
            <th className="px-4 py-2 font-medium">Status</th>
            <th className="px-4 py-2 text-right font-medium" title="Submitted / Interviewing / Selected of positions">
              Sub · Int · Sel
            </th>
            <th className="px-4 py-2 font-medium">Posted</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {jobs.map((j) => {
            const c = counts.get(j.id) ?? ZERO_COUNTS;
            return (
              <tr key={j.id} className="align-top">
                <td className="px-4 py-2">
                  <Link href={`${detailBase}/${j.id}`} className="font-medium text-blue-700 hover:underline">
                    {j.title}
                  </Link>
                  <div className="text-xs text-gray-500">{j.employment_types.join(", ") || "—"}</div>
                </td>
                <td className="px-4 py-2">
                  <div>{j.vendor_companies?.name ?? "—"}</div>
                  <div className="text-xs text-gray-500">{j.end_client || "—"}</div>
                  {j.contact_email && <div className="text-xs text-gray-500">{j.contact_email}</div>}
                </td>
                <td className="max-w-xs px-4 py-2">
                  <Tags items={j.skills} />
                </td>
                <td className="px-4 py-2">
                  {j.location || "—"}
                  <div className="text-xs text-gray-500">{WORK_MODE_LABEL[j.work_mode]}</div>
                </td>
                <td className="px-4 py-2 whitespace-nowrap">{formatRate(j.max_bill_rate)}</td>
                <td className="px-4 py-2 whitespace-nowrap">
                  {payRateCell ? payRateCell(j) : formatRate(j.candidate_pay_rate)}
                </td>
                <td className="px-4 py-2">
                  <JobStatusBadge status={j.status} />
                </td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  {c.submitted} · {c.interviewing} · {c.selected}/{j.positions}
                </td>
                <td className="px-4 py-2 whitespace-nowrap">{new Date(j.created_at).toLocaleDateString()}</td>
              </tr>
            );
          })}
          {jobs.length === 0 && (
            <tr>
              <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                No jobs.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
