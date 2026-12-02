import { requireRole } from "@/lib/auth";
import { StaffJobDetail } from "@/components/StaffJobDetail";

type Props = { params: Promise<{ id: string }> };

export default async function RecruiterJobPage({ params }: Props) {
  await requireRole("recruiter");
  const { id } = await params;
  return <StaffJobDetail jobId={id} basePath="/recruiter/jobs" showSuggestions />;
}
