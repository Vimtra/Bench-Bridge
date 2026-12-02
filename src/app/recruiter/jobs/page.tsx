import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/AppShell";
import { StaffJobsTable, StatusFilter, loadStaffJobs, parseStatus } from "@/components/StaffJobsTable";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function RecruiterJobsPage({ searchParams }: Props) {
  await requireRole("recruiter");
  const sp = await searchParams;
  const status = parseStatus(sp.status);
  const search = typeof sp.q === "string" ? sp.q : "";
  const { jobs, counts, error } = await loadStaffJobs(status, search);

  return (
    <>
      <PageHeader title="Jobs" description="Every vendor requirement, with submission counts across all recruiters." />
      <StatusFilter base="/recruiter/jobs" active={status} search={search} />
      {error && <p className="mb-2 text-sm text-red-600">Could not load jobs.</p>}
      <StaffJobsTable detailBase="/recruiter/jobs" jobs={jobs} counts={counts} />
    </>
  );
}
