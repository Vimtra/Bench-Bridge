import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/AppShell";
import { ActivityLog, readActivityFilters } from "@/components/ActivityLog";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const href = (type: string, id: string) =>
  type === "candidate"
    ? `/recruiter/candidates/${id}`
    : type === "submission"
      ? `/recruiter/submissions/${id}`
      : type === "job"
        ? `/recruiter/jobs/${id}`
        : null;

export default async function RecruiterActivityPage({ searchParams }: Props) {
  await requireRole("recruiter");
  const filters = readActivityFilters(await searchParams);
  return (
    <>
      <PageHeader title="My activity" description="Everything you've done in BenchBridge." />
      {/* RLS returns only the recruiter's own actions */}
      <ActivityLog filters={{ ...filters, actor: undefined }} basePath="/recruiter/activity" showActorFilter={false} entityHref={href} />
    </>
  );
}
