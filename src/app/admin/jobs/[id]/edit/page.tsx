import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { JOB_STATUSES } from "@/lib/constants";
import type { Job } from "@/lib/jobs";
import { JobStatusBadge } from "@/components/JobBadges";
import { JobForm } from "@/app/vendor/jobs/JobForm";
import { adminSaveJob, adminSetJobStatus } from "../../actions";

type Props = { params: Promise<{ id: string }> };

export default async function AdminEditJobPage({ params }: Props) {
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();
  const { data: job } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle<Job>();
  if (!job) notFound();

  return (
    <>
      <Link href={`/admin/jobs/${id}`} className="text-sm text-blue-700 hover:underline">
        ← Back to job
      </Link>
      <div className="mt-3 mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">Edit job</h1>
        <JobStatusBadge status={job.status} />
      </div>
      <div className="mb-6 flex flex-wrap gap-2">
        {JOB_STATUSES.filter((s) => s.value !== job.status).map((s) => (
          <form key={s.value} action={adminSetJobStatus}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value={s.value} />
            <button className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">
              Mark {s.label}
            </button>
          </form>
        ))}
      </div>
      <JobForm job={job} defaultEmail={job.contact_email ?? ""} action={adminSaveJob} />
    </>
  );
}
