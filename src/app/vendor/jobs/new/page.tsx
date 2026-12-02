import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/AppShell";
import { JobForm } from "../JobForm";

export default async function NewJobPage() {
  const user = await requireRole("vendor");
  return (
    <>
      <PageHeader
        title="Post a job"
        description="Candidates see the role without your company or end-client name. Our recruiters will submit matching candidates to the contact email."
      />
      <JobForm defaultEmail={user.email} />
    </>
  );
}
