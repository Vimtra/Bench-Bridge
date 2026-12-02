import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WORK_MODE_LABEL, type WorkMode } from "@/lib/constants";
import { PageHeader } from "@/components/AppShell";
import { CandidateStatusBadge } from "@/components/candidate/CandidateStatusBadge";
import { RtrRequests } from "./RtrRequests";

type MyApplication = {
  job_id: string;
  title: string;
  location: string | null;
  work_mode: WorkMode;
  application_id: string | null;
  applied_at: string | null;
  submission_id: string | null;
  status: string;
  last_update: string | null;
};

export default async function MyApplicationsPage() {
  await requireRole("candidate");
  const supabase = await createClient();
  const { data } = await supabase
    .from("my_applications")
    .select("job_id, title, location, work_mode, application_id, applied_at, submission_id, status, last_update")
    .order("last_update", { ascending: false })
    .returns<MyApplication[]>();
  const rows = data ?? [];

  return (
    <>
      <PageHeader title="My applications" description="Jobs you applied to and jobs your recruiter submitted you for." />

      <RtrRequests />

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Job</th>
              <th className="px-4 py-2 font-medium">Location</th>
              <th className="px-4 py-2 font-medium">How</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Last update</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.job_id}>
                <td className="px-4 py-2">
                  <Link href={`/candidate/jobs/${r.job_id}`} className="font-medium text-blue-700 hover:underline">
                    {r.title}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  {r.location || "—"} · {WORK_MODE_LABEL[r.work_mode]}
                </td>
                <td className="px-4 py-2 text-gray-600">{r.application_id ? "You applied" : "Recruiter submitted"}</td>
                <td className="px-4 py-2">
                  <CandidateStatusBadge status={r.status} />
                </td>
                <td className="px-4 py-2">{r.last_update ? new Date(r.last_update).toLocaleDateString() : "—"}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                  No applications yet.{" "}
                  <Link href="/candidate/jobs" className="text-blue-700 hover:underline">
                    Browse jobs
                  </Link>
                  .
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
