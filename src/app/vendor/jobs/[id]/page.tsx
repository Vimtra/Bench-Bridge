import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getJobCounts, ZERO_COUNTS, type Job } from "@/lib/jobs";
import { JOB_STATUSES, WORK_MODE_LABEL, formatRate } from "@/lib/constants";
import { StatCard } from "@/components/AppShell";
import { JobStatusBadge, Tags } from "@/components/JobBadges";
import { JobForm } from "../JobForm";
import { setJobStatus } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function VendorJobPage({ params, searchParams }: Props) {
  const user = await requireRole("vendor");
  const { id } = await params;
  const { posted } = await searchParams;

  const supabase = await createClient();
  // RLS only returns jobs from the vendor's own company.
  const { data: job } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle<Job>();
  if (!job) notFound();

  const counts = (await getJobCounts()).get(job.id) ?? ZERO_COUNTS;

  return (
    <>
      <Link href="/vendor" className="text-sm text-blue-700 hover:underline">
        ← All jobs
      </Link>

      {posted && (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Job posted. Our recruiters can see it now.
        </p>
      )}

      <div className="mt-4 mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{job.title}</h1>
        <JobStatusBadge status={job.status} />
      </div>

      <div className="mb-6 grid grid-cols-3 gap-4">
        <StatCard label="Submitted" value={counts.submitted} />
        <StatCard label="Interviewing" value={counts.interviewing} />
        <StatCard label="Selected" value={`${counts.selected} / ${job.positions}`} />
      </div>

      <section className="mb-6 rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-3 font-semibold">Status</h2>
        <div className="flex flex-wrap gap-2">
          {JOB_STATUSES.map((s) => (
            <form key={s.value} action={setJobStatus}>
              <input type="hidden" name="id" value={job.id} />
              <input type="hidden" name="status" value={s.value} />
              <button
                type="submit"
                disabled={job.status === s.value}
                className={`rounded-lg border px-3 py-1.5 text-sm ${
                  job.status === s.value
                    ? "border-blue-700 bg-blue-600 text-white"
                    : "border-gray-300 bg-white hover:bg-gray-50"
                }`}
              >
                {s.label}
              </button>
            </form>
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-500">
          The job is marked Filled automatically when our recruiters report enough selected candidates.
        </p>
      </section>

      <section className="mb-6 rounded-lg border border-gray-200 bg-white p-5 text-sm">
        <h2 className="mb-3 font-semibold">Summary</h2>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <Row label="End client" value={job.end_client || "—"} />
          <Row label="Location" value={`${job.location || "—"} · ${WORK_MODE_LABEL[job.work_mode]}`} />
          <Row label="Max bill rate" value={formatRate(job.max_bill_rate)} />
          <Row label="Duration" value={job.duration || "—"} />
          <Row label="Contact email" value={job.contact_email || "—"} />
          <Row label="Posted" value={new Date(job.created_at).toLocaleDateString()} />
          <div className="sm:col-span-2">
            <dt className="text-gray-500">Skills</dt>
            <dd className="mt-1">
              <Tags items={job.skills} />
            </dd>
          </div>
        </dl>
      </section>

      <h2 className="mb-3 font-semibold">Edit job</h2>
      <JobForm job={job} defaultEmail={user.email} />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
