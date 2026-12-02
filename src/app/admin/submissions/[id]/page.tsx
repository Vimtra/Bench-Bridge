import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatRate } from "@/lib/constants";
import { Notes } from "@/components/notes/Notes";

type Props = { params: Promise<{ id: string }> };

type Sub = {
  id: string;
  status: string;
  rtr_status: string;
  rtr_at: string | null;
  rtr_ip: string | null;
  rtr_file_path: string | null;
  pay_rate: number | null;
  bill_rate: number | null;
  margin: number | null;
  dup_override_reason: string | null;
  submitted_at: string | null;
  created_at: string;
  candidate_id: string;
  candidates: { first_name: string; last_name: string; email: string | null } | null;
  jobs: { id: string; title: string; end_client: string | null; contact_email: string | null; vendor_companies: { name: string } | null } | null;
  recruiter: { full_name: string } | null;
};

export default async function AdminSubmissionPage({ params }: Props) {
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("submissions")
    .select(
      "id, status, rtr_status, rtr_at, rtr_ip, rtr_file_path, pay_rate, bill_rate, margin, dup_override_reason, submitted_at, created_at, candidate_id, candidates(first_name, last_name, email), jobs(id, title, end_client, contact_email, vendor_companies(name)), recruiter:profiles!submissions_recruiter_id_fkey(full_name)",
    )
    .eq("id", id)
    .maybeSingle<Sub>();
  if (!s) notFound();

  const [{ data: interviews }, { data: placement }] = await Promise.all([
    supabase
      .from("interviews")
      .select("id, round, scheduled_at, mode, interviewer, feedback, result")
      .eq("submission_id", id)
      .order("round"),
    supabase.from("placements").select("start_date, end_date, pay_rate, bill_rate, margin").eq("submission_id", id).maybeSingle(),
  ]);
  const rtrUrl = s.rtr_file_path
    ? (await createAdminClient().storage.from("rtr").createSignedUrl(s.rtr_file_path, 600)).data?.signedUrl
    : null;

  const item = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-sm">{value || "—"}</dd>
    </div>
  );

  return (
    <>
      <Link href="/admin/submissions" className="text-sm text-blue-700 hover:underline">
        ← All submissions
      </Link>
      <h1 className="mt-3 text-2xl font-semibold">
        <Link href={`/admin/candidates/${s.candidate_id}`} className="hover:underline">
          {s.candidates ? `${s.candidates.first_name} ${s.candidates.last_name}`.trim() : "—"}
        </Link>{" "}
        → {s.jobs?.title ?? "—"}
      </h1>
      <p className="mb-6 text-sm text-gray-600">
        {s.jobs?.vendor_companies?.name ?? "—"} · end client {s.jobs?.end_client ?? "—"} · recruiter {s.recruiter?.full_name ?? "—"}
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-gray-200 bg-white p-4">
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {item("Status", s.status.replace("_", " "))}
              {item("Pay rate", formatRate(s.pay_rate))}
              {item("Bill rate", formatRate(s.bill_rate))}
              {item("Margin", formatRate(s.margin))}
              {item("RTR", s.rtr_status)}
              {item("RTR at", s.rtr_at && new Date(s.rtr_at).toLocaleString())}
              {item("RTR IP", s.rtr_ip)}
              {item("RTR file", rtrUrl && <a href={rtrUrl} className="text-blue-700 hover:underline">Download</a>)}
              {item("Submitted", s.submitted_at && new Date(s.submitted_at).toLocaleString())}
              {item("Created", new Date(s.created_at).toLocaleString())}
              {item("Vendor contact", s.jobs?.contact_email)}
              {item("Duplicate override", s.dup_override_reason)}
            </dl>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Interviews</h2>
            <ul className="divide-y divide-gray-100 text-sm">
              {(interviews ?? []).map((i) => (
                <li key={i.id} className="py-2">
                  <div>
                    Round {i.round} · {i.scheduled_at ? new Date(i.scheduled_at).toLocaleString() : "unscheduled"} · {i.mode ?? "—"} ·{" "}
                    <strong>{i.result}</strong>
                  </div>
                  <div className="text-xs text-gray-500">
                    {i.interviewer ?? ""} {i.feedback ? `· ${i.feedback}` : ""}
                  </div>
                </li>
              ))}
              {!interviews?.length && <li className="py-2 text-gray-500">No interviews.</li>}
            </ul>
          </section>

          {placement && (
            <section className="rounded-lg border border-gray-200 bg-white p-4">
              <h2 className="mb-2 font-semibold">Placement</h2>
              <dl className="grid grid-cols-2 gap-4 md:grid-cols-5">
                {item("Start", placement.start_date)}
                {item("End", placement.end_date)}
                {item("Pay", formatRate(placement.pay_rate))}
                {item("Bill", formatRate(placement.bill_rate))}
                {item("Margin", formatRate(placement.margin))}
              </dl>
            </section>
          )}
        </div>
        <div>
          <Notes entityType="submission" entityId={s.id} path={`/admin/submissions/${s.id}`} />
        </div>
      </div>
    </>
  );
}
