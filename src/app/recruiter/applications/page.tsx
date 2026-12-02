import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { matchScore } from "@/lib/match";
import { PageHeader } from "@/components/AppShell";
import { MatchBadge } from "@/components/candidate/MatchBadge";
import { setApplicationStatus } from "../actions";

type Row = {
  id: string;
  status: "applied" | "reviewed" | "converted" | "declined";
  created_at: string;
  candidate_id: string;
  job_id: string;
  candidates: {
    first_name: string;
    last_name: string;
    skills: string[];
    primary_skill: string | null;
    visa: string | null;
    work_types: string[];
    location: string | null;
    willing_to_relocate: boolean;
    experience_years: number | null;
    resume_path: string | null;
  } | null;
  jobs: {
    title: string;
    status: string;
    skills: string[];
    visa_allowed: string[];
    employment_types: string[];
    location: string | null;
    work_mode: string;
    experience_min: number | null;
    vendor_companies: { name: string } | null;
  } | null;
};

const FILTERS = [
  { value: "new", label: "New", statuses: ["applied", "reviewed"] },
  { value: "converted", label: "Submitted", statuses: ["converted"] },
  { value: "declined", label: "Declined", statuses: ["declined"] },
  { value: "all", label: "All", statuses: ["applied", "reviewed", "converted", "declined"] },
] as const;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ApplicationsInboxPage({ searchParams }: Props) {
  await requireRole("recruiter");
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.value === sp.show) ?? FILTERS[0];

  const supabase = await createClient();
  // RLS: applications of candidates I own.
  const { data } = await supabase
    .from("applications")
    .select(
      "id, status, created_at, candidate_id, job_id, candidates(first_name, last_name, skills, primary_skill, visa, work_types, location, willing_to_relocate, experience_years, resume_path), jobs(title, status, skills, visa_allowed, employment_types, location, work_mode, experience_min, vendor_companies(name))",
    )
    .in("status", [...filter.statuses])
    .order("created_at", { ascending: false })
    .limit(500)
    .returns<Row[]>();
  const rows = data ?? [];

  return (
    <>
      <PageHeader title="Applications inbox" description="Jobs your candidates applied to. Review them, then submit or decline." />
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/recruiter/applications?show=${f.value}`}
            className={`rounded-full border px-3 py-1 ${
              f.value === filter.value ? "border-blue-700 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Candidate</th>
              <th className="px-4 py-2 font-medium">Job</th>
              <th className="px-4 py-2 font-medium">Match</th>
              <th className="px-4 py-2 font-medium">Applied</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => {
              const c = r.candidates;
              const j = r.jobs;
              const score = c && j ? matchScore(c, j) : null;
              const open = j?.status === "open";
              return (
                <tr key={r.id} className={r.status === "applied" ? "bg-blue-50/40" : ""}>
                  <td className="px-4 py-2">
                    <Link href={`/recruiter/candidates/${r.candidate_id}`} className="font-medium text-blue-700 hover:underline">
                      {c ? `${c.first_name} ${c.last_name}` : "—"}
                    </Link>
                    <p className="text-xs text-gray-500">
                      {[c?.primary_skill, c?.visa, c?.location].filter(Boolean).join(" · ")}
                      {!c?.resume_path && <span className="text-red-600"> · no resume</span>}
                    </p>
                  </td>
                  <td className="px-4 py-2">
                    <Link href={`/recruiter/jobs/${r.job_id}`} className="text-blue-700 hover:underline">
                      {j?.title ?? "—"}
                    </Link>
                    <p className="text-xs text-gray-500">
                      {j?.vendor_companies?.name} · {j?.status}
                    </p>
                  </td>
                  <td className="px-4 py-2">{score != null && <MatchBadge score={score} />}</td>
                  <td className="px-4 py-2">{new Date(r.created_at).toLocaleDateString()}</td>
                  <td className="px-4 py-2">{r.status === "converted" ? "submitted" : r.status}</td>
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-2">
                      {(r.status === "applied" || r.status === "reviewed") && open && (
                        <Link
                          href={`/recruiter/submissions/new?candidate=${r.candidate_id}&job=${r.job_id}&application=${r.id}`}
                          className="rounded-lg bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700"
                        >
                          Submit
                        </Link>
                      )}
                      {r.status === "applied" && (
                        <StatusButton id={r.id} status="reviewed" label="Mark reviewed" />
                      )}
                      {(r.status === "applied" || r.status === "reviewed") && (
                        <StatusButton id={r.id} status="declined" label="Decline" />
                      )}
                      {r.status === "declined" && <StatusButton id={r.id} status="reviewed" label="Undo" />}
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                  Nothing here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function StatusButton({ id, status, label }: { id: string; status: string; label: string }) {
  return (
    <form action={setApplicationStatus}>
      <input type="hidden" name="application_id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className="rounded-lg border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50">{label}</button>
    </form>
  );
}
