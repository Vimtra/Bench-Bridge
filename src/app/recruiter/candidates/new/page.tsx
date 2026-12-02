import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { PageHeader } from "@/components/AppShell";
import { CandidateForm, EMPTY_CANDIDATE } from "@/components/candidate/CandidateForm";
import { addCandidate } from "../../actions";

export default async function AddCandidatePage() {
  await requireRole("recruiter");
  return (
    <>
      <Link href="/recruiter/candidates" className="text-sm text-blue-700 hover:underline">
        ← My bench
      </Link>
      <div className="mt-4">
        <PageHeader
          title="Add candidate"
          description="Upload the resume to auto-fill. We check email, phone, LinkedIn and name (either order) for duplicates. If another recruiter already owns this person, you'll see who."
        />
      </div>
      <CandidateForm
        action={addCandidate}
        initial={EMPTY_CANDIDATE}
        emailEditable
        checkDuplicates
        submitLabel="Add to my bench"
      />
    </>
  );
}
