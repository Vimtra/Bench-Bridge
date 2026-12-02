import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/AppShell";
import { formatRate } from "@/lib/constants";
import { DownloadLink } from "@/components/DownloadLink";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const SUBMISSION_STATUSES = [
  "rtr_pending",
  "rtr_declined",
  "submitted",
  "interview",
  "selected",
  "rejected",
  "withdrawn",
] as const;

type Row = {
  id: string;
  status: string;
  rtr_status: string;
  pay_rate: number | null;
  bill_rate: number | null;
  margin: number | null;
  submitted_at: string | null;
  created_at: string;
  candidates: { id: string; first_name: string; last_name: string } | null;
  jobs: { title: string; end_client: string | null; vendor_companies: { name: string } | null } | null;
  recruiter: { full_name: string } | null;
};

export default async function AdminSubmissionsPage({ searchParams }: Props) {
  await requireRole("admin");
  const sp = await searchParams;
  const status = SUBMISSION_STATUSES.find((s) => s === sp.status) ?? null;
  const recruiter = typeof sp.recruiter === "string" && /^[0-9a-f-]{36}$/i.test(sp.recruiter) ? sp.recruiter : "";

  const supabase = await createClient();
  let q = supabase
    .from("submissions")
    .select(
      "id, status, rtr_status, pay_rate, bill_rate, margin, submitted_at, created_at, candidates(id, first_name, last_name), jobs(title, end_client, vendor_companies(name)), recruiter:profiles!submissions_recruiter_id_fkey(full_name)",
    )
    .order("created_at", { ascending: false })
    .limit(500);
  if (status) q = q.eq("status", status);
  if (recruiter) q = q.eq("recruiter_id", recruiter);
  const [{ data, error }, { data: recruiters }] = await Promise.all([
    q.returns<Row[]>(),
    supabase.from("profiles").select("id, full_name").in("role", ["recruiter", "manager"]).order("full_name"),
  ]);
  const rows = data ?? [];
  const margin = rows.filter((r) => ["submitted", "interview", "selected"].includes(r.status)).reduce((a, r) => a + Number(r.margin ?? 0), 0);

  return (
    <>
      <PageHeader title="Submissions" description="Every submission with rates and margin." />
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <select name="status" defaultValue={status ?? ""} className="rounded-lg border border-gray-300 bg-white px-3 py-2">
          <option value="">All statuses</option>
          {SUBMISSION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace("_", " ")}
            </option>
          ))}
        </select>
        <select name="recruiter" defaultValue={recruiter} className="rounded-lg border border-gray-300 bg-white px-3 py-2">
          <option value="">All recruiters</option>
          {(recruiters ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.full_name}
            </option>
          ))}
        </select>
        <button className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white">Filter</button>
        <span className="ml-auto flex gap-4">
          <DownloadLink href="/admin/export/submissions">Export submissions CSV</DownloadLink>
          <DownloadLink href="/admin/export/placements">Export placements CSV</DownloadLink>
        </span>
      </form>
      <p className="mb-2 text-xs text-gray-500">
        {rows.length} shown · active pipeline margin {formatRate(margin)}
      </p>
      {error && <p className="mb-2 text-sm text-red-600">Could not load submissions.</p>}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Candidate</th>
              <th className="px-4 py-2 font-medium">Job / vendor / client</th>
              <th className="px-4 py-2 font-medium">Recruiter</th>
              <th className="px-4 py-2 text-right font-medium">Pay</th>
              <th className="px-4 py-2 text-right font-medium">Bill</th>
              <th className="px-4 py-2 text-right font-medium">Margin</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((s) => (
              <tr key={s.id} className="align-top">
                <td className="px-4 py-2">
                  <Link href={`/admin/submissions/${s.id}`} className="font-medium text-blue-700 hover:underline">
                    {s.candidates ? `${s.candidates.first_name} ${s.candidates.last_name}`.trim() : "—"}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  <div>{s.jobs?.title ?? "—"}</div>
                  <div className="text-xs text-gray-500">
                    {s.jobs?.vendor_companies?.name ?? "—"} · {s.jobs?.end_client ?? "—"}
                  </div>
                </td>
                <td className="px-4 py-2">{s.recruiter?.full_name ?? "—"}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap">{formatRate(s.pay_rate)}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap">{formatRate(s.bill_rate)}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap">{formatRate(s.margin)}</td>
                <td className="px-4 py-2">
                  {s.status.replace("_", " ")}
                  <div className="text-xs text-gray-500">RTR {s.rtr_status}</div>
                </td>
                <td className="px-4 py-2 whitespace-nowrap">{new Date(s.submitted_at ?? s.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-500">
                  No submissions.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
