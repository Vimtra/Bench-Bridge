import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatRate } from "@/lib/constants";
import { fullName, resumeDownloadUrl, type Candidate } from "@/lib/candidates";
import { Tags } from "@/components/JobBadges";
import { Notes } from "@/components/notes/Notes";
import { CandidateForm } from "@/components/candidate/CandidateForm";
import { toFormValues } from "@/components/candidate/values";
import { SubmissionStatusBadge } from "@/components/SubmissionStatusBadge";
import { setApplicationStatus, updateCandidate } from "../../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type AppRow = { id: string; status: string; created_at: string; job_id: string; jobs: { title: string; status: string } | null };
type SubRow = {
  id: string;
  status: string;
  rtr_status: string;
  pay_rate: number | null;
  bill_rate: number | null;
  created_at: string;
  jobs: { title: string } | null;
};
type HistRow = { id: string; reason: string | null; created_at: string; to_owner: string | null; from_owner: string | null };

export default async function RecruiterCandidatePage({ params, searchParams }: Props) {
  const user = await requireRole("recruiter");
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();

  // RLS returns the candidate only if I own it.
  const { data: c } = await supabase.from("candidates").select("*").eq("id", id).maybeSingle<Candidate>();
  if (!c) notFound();

  const [{ data: apps }, { data: subs }, { data: history }, resumeUrl] = await Promise.all([
    supabase
      .from("applications")
      .select("id, status, created_at, job_id, jobs(title, status)")
      .eq("candidate_id", id)
      .order("created_at", { ascending: false })
      .returns<AppRow[]>(),
    supabase
      .from("submissions")
      .select("id, status, rtr_status, pay_rate, bill_rate, created_at, jobs(title)")
      .eq("candidate_id", id)
      .order("created_at", { ascending: false })
      .returns<SubRow[]>(),
    supabase
      .from("ownership_history")
      .select("id, reason, created_at, to_owner, from_owner")
      .eq("candidate_id", id)
      .order("created_at", { ascending: false })
      .returns<HistRow[]>(),
    resumeDownloadUrl(c.resume_path, `${c.first_name}-${c.last_name}-resume`),
  ]);
  const submittedJobs = new Set((subs ?? []).map((s) => s.jobs?.title));

  return (
    <>
      <Link href="/recruiter/candidates" className="text-sm text-blue-700 hover:underline">
        ← My bench
      </Link>
      {sp.claimed && (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Claimed. This candidate is now on your bench.
        </p>
      )}
      {sp.added && (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Candidate added to your bench.</p>
      )}

      <div className="mt-4 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{fullName(c)}</h1>
          <p className="text-sm text-gray-600">
            {[c.primary_skill, c.experience_years != null ? `${c.experience_years} yrs` : null, c.visa, c.location]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-1 text-sm">
            {c.email && (
              <a href={`mailto:${c.email}`} className="mr-4 text-blue-700 hover:underline">
                {c.email}
              </a>
            )}
            {c.phone && <span className="mr-4">{c.phone}</span>}
            {c.linkedin_url && (
              <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
                LinkedIn
              </a>
            )}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {c.user_id ? "Has a candidate login" : "Added by recruiter (no login)"} · expected {formatRate(c.expected_rate)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {resumeUrl ? (
            <a
              href={resumeUrl}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm hover:bg-gray-50"
            >
              Download resume
            </a>
          ) : (
            <span className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">No resume</span>
          )}
          <Link
            href={`/recruiter/submissions/new?candidate=${c.id}`}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Submit to a job
          </Link>
        </div>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-gray-200 bg-white p-5">
          <h2 className="mb-3 font-semibold">Applications</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {(apps ?? []).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <Link href={`/recruiter/jobs/${a.job_id}`} className="font-medium text-blue-700 hover:underline">
                    {a.jobs?.title ?? "Job"}
                  </Link>
                  <p className="text-xs text-gray-500">
                    {a.status} · {new Date(a.created_at).toLocaleDateString()} · job {a.jobs?.status}
                  </p>
                </div>
                <div className="flex gap-2">
                  {a.status !== "converted" && !submittedJobs.has(a.jobs?.title) && a.jobs?.status === "open" && (
                    <Link
                      href={`/recruiter/submissions/new?candidate=${c.id}&job=${a.job_id}&application=${a.id}`}
                      className="rounded-lg bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      Submit
                    </Link>
                  )}
                  {a.status !== "declined" && a.status !== "converted" && (
                    <form action={setApplicationStatus}>
                      <input type="hidden" name="application_id" value={a.id} />
                      <input type="hidden" name="status" value="declined" />
                      <button className="rounded-lg border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50">Decline</button>
                    </form>
                  )}
                </div>
              </li>
            ))}
            {!apps?.length && <li className="py-3 text-gray-500">No applications.</li>}
          </ul>
        </section>

        <section className="rounded-lg border border-gray-200 bg-white p-5">
          <h2 className="mb-3 font-semibold">Submissions</h2>
          <ul className="divide-y divide-gray-100 text-sm">
            {(subs ?? []).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <Link href={`/recruiter/submissions/${s.id}`} className="font-medium text-blue-700 hover:underline">
                    {s.jobs?.title ?? "Job"}
                  </Link>
                  <p className="text-xs text-gray-500">
                    pay {formatRate(s.pay_rate)} · bill {formatRate(s.bill_rate)} · {new Date(s.created_at).toLocaleDateString()}
                  </p>
                </div>
                <SubmissionStatusBadge status={s.status} rtrStatus={s.rtr_status} />
              </li>
            ))}
            {!subs?.length && <li className="py-3 text-gray-500">Not submitted anywhere yet.</li>}
          </ul>
        </section>
      </div>

      <section className="mb-6 rounded-lg border border-gray-200 bg-white p-5 text-sm">
        <h2 className="mb-2 font-semibold">Profile</h2>
        {c.summary && <p className="mb-3 whitespace-pre-wrap text-gray-800">{c.summary}</p>}
        <Tags items={c.skills} empty="No skills listed" />
        <p className="mt-3 text-gray-600">
          Employment: {c.work_types.join(", ") || "—"} · Relocate: {c.willing_to_relocate ? "yes" : "no"} · Available:{" "}
          {c.available_from ? new Date(c.available_from).toLocaleDateString() : "—"}
        </p>
        <p className="mt-3 text-xs text-gray-500">
          Ownership:{" "}
          {(history ?? [])
            .map((h) => `${h.reason ?? "changed"} ${new Date(h.created_at).toLocaleDateString()}${h.to_owner === user.id ? " (you)" : ""}`)
            .join(" · ") || "—"}
        </p>
      </section>

      <div className="mb-6">
        <Notes entityType="candidate" entityId={c.id} path={`/recruiter/candidates/${c.id}`} />
      </div>

      <h2 className="mb-3 font-semibold">Edit candidate</h2>
      <CandidateForm
        action={updateCandidate}
        initial={toFormValues(c)}
        emailEditable={!c.user_id}
        submitLabel="Save changes"
        hidden={{ candidate_id: c.id }}
        currentResume={c.resume_path ? { name: "Download current resume", url: resumeUrl } : null}
      />
    </>
  );
}
