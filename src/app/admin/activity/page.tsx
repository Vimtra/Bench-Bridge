import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/AppShell";
import { ActivityLog, readActivityFilters } from "@/components/ActivityLog";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const href = (type: string, id: string) =>
  type === "candidate"
    ? `/admin/candidates/${id}`
    : type === "submission"
      ? `/admin/submissions/${id}`
      : type === "job"
        ? `/admin/jobs/${id}`
        : null;

export default async function AdminActivityPage({ searchParams }: Props) {
  await requireRole("admin");
  const filters = readActivityFilters(await searchParams);
  return (
    <>
      <PageHeader title="Activity log" description="Every recorded action: who, what, when." />
      <ActivityLog filters={filters} basePath="/admin/activity" showActorFilter entityHref={href} />
    </>
  );
}
