import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/AppShell";
import { StaffJobsTable, StatusFilter, loadStaffJobs, parseStatus } from "@/components/StaffJobsTable";
import { PayRateForm } from "./PayRateForm";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminJobsPage({ searchParams }: Props) {
  await requireRole("admin");
  const sp = await searchParams;
  const status = parseStatus(sp.status);
  const search = typeof sp.q === "string" ? sp.q : "";
  const { jobs, counts, error } = await loadStaffJobs(status, search);

  return (
    <>
      <PageHeader
        title="Jobs"
        description="All vendor jobs. Set the candidate-facing pay rate here (candidates never see the bill rate)."
      />
      <StatusFilter base="/admin/jobs" active={status} search={search} />
      {error && <p className="mb-2 text-sm text-red-600">Could not load jobs.</p>}
      <StaffJobsTable
        detailBase="/admin/jobs"
        jobs={jobs}
        counts={counts}
        payRateCell={(j) => <PayRateForm jobId={j.id} value={j.candidate_pay_rate} />}
      />
    </>
  );
}
