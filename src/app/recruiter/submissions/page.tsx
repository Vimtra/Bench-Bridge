import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatRate } from "@/lib/constants";
import { rtrGiven, type Submission } from "@/lib/submissions";
import { PageHeader } from "@/components/AppShell";
import { SubmissionStatusBadge } from "@/components/SubmissionStatusBadge";

type Row = Submission & {
  candidates: { first_name: string; last_name: string } | null;
  jobs: { title: string; end_client: string | null; vendor_companies: { name: string } | null } | null;
};

const FILTERS = [
  { value: "active", label: "Active", match: (s: Submission) => ["submitted", "interview"].includes(s.status) },
  { value: "ready", label: "Ready to send", match: (s: Submission) => s.status === "rtr_pending" && rtrGiven(s) },
  { value: "rtr", label: "Awaiting RTR", match: (s: Submission) => s.status === "rtr_pending" && s.rtr_status === "pending" },
  { value: "selected", label: "Selected", match: (s: Submission) => s.status === "selected" },
  { value: "closed", label: "Closed", match: (s: Submission) => ["rejected", "withdrawn", "rtr_declined"].includes(s.status) },
  { value: "all", label: "All", match: () => true },
] as const;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SubmissionsPage({ searchParams }: Props) {
  await requireRole("recruiter");
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.value === sp.show) ?? FILTERS[0];

  const supabase = await createClient();
  // RLS: only my submissions.
  const { data } = await supabase
    .from("submissions")
    .select("*, candidates(first_name, last_name), jobs(title, end_client, vendor_companies(name))")
    .order("updated_at", { ascending: false })
    .limit(2000)
    .returns<Row[]>();
  const all = data ?? [];
  const rows = all.filter(filter.match);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Submissions" description="Your pipeline: RTR, sent to vendor, interviews, outcomes." />
        <Link
          href="/recruiter/submissions/new"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          + New submission
        </Link>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/recruiter/submissions?show=${f.value}`}
            className={`rounded-full border px-3 py-1 ${
              f.value === filter.value ? "border-blue-700 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700"
            }`}
          >
            {f.label} ({all.filter(f.match).length})
          </Link>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Candidate</th>
              <th className="px-4 py-2 font-medium">Job / vendor</th>
              <th className="px-4 py-2 text-right font-medium">Pay</th>
              <th className="px-4 py-2 text-right font-medium">Bill</th>
              <th className="px-4 py-2 text-right font-medium">Margin</th>
              <th className="px-4 py-2 font-medium">RTR</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((s) => (
              <tr key={s.id} className="hover:bg-gray-50">
                <td className="px-4 py-2">
                  <Link href={`/recruiter/submissions/${s.id}`} className="font-medium text-blue-700 hover:underline">
                    {s.candidates ? `${s.candidates.first_name} ${s.candidates.last_name}` : "(reassigned)"}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  {s.jobs?.title}
                  <p className="text-xs text-gray-500">
                    {s.jobs?.vendor_companies?.name}
                    {s.jobs?.end_client ? ` · ${s.jobs.end_client}` : ""}
                  </p>
                </td>
                <td className="px-4 py-2 text-right">{formatRate(s.pay_rate)}</td>
                <td className="px-4 py-2 text-right">{formatRate(s.bill_rate)}</td>
                <td className="px-4 py-2 text-right">{formatRate(s.margin)}</td>
                <td className="px-4 py-2">{s.rtr_status}</td>
                <td className="px-4 py-2">
                  <SubmissionStatusBadge status={s.status} rtrStatus={s.rtr_status} />
                </td>
                <td className="px-4 py-2">{new Date(s.updated_at).toLocaleDateString()}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-500">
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
