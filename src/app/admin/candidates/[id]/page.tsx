import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fullName, resumeDownloadUrl, type Candidate } from "@/lib/candidates";
import { formatRate } from "@/lib/constants";
import { Tags } from "@/components/JobBadges";
import { Notes } from "@/components/notes/Notes";
import { ReassignForm } from "../ReassignForm";

type Props = { params: Promise<{ id: string }> };

export default async function AdminCandidatePage({ params }: Props) {
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();

  const { data: c } = await supabase.from("candidates").select("*").eq("id", id).maybeSingle<Candidate>();
  if (!c) notFound();

  const [{ data: recruiters }, { data: history }, { data: apps }, { data: subs }, resumeUrl] = await Promise.all([
    supabase.from("profiles").select("id, full_name, status").in("role", ["recruiter", "manager"]).order("full_name"),
    supabase
      .from("ownership_history")
      .select("id, from_owner, to_owner, changed_by, reason, created_at")
      .eq("candidate_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("applications")
      .select("id, status, created_at, jobs(title)")
      .eq("candidate_id", id)
      .order("created_at", { ascending: false })
      .returns<{ id: string; status: string; created_at: string; jobs: { title: string } | null }[]>(),
    supabase
      .from("submissions")
      .select("id, status, rtr_status, pay_rate, bill_rate, margin, recruiter_id, submitted_at, created_at, jobs(title, vendor_companies(name))")
      .eq("candidate_id", id)
      .order("created_at", { ascending: false })
      .returns<
        {
          id: string;
          status: string;
          rtr_status: string;
          pay_rate: number | null;
          bill_rate: number | null;
          margin: number | null;
          recruiter_id: string;
          submitted_at: string | null;
          created_at: string;
          jobs: { title: string; vendor_companies: { name: string } | null } | null;
        }[]
      >(),
    resumeDownloadUrl(c.resume_path, `${fullName(c)} resume`),
  ]);

  // ownership history can name admins too
  const { data: people } = await supabase.from("profiles").select("id, full_name").in("role", ["admin", "recruiter", "manager"]);
  const name = (pid: string | null) => (pid ? (people?.find((p) => p.id === pid)?.full_name ?? "—") : "—");
  const activeRecruiters = (recruiters ?? []).filter((r) => r.status === "active");

  const row = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-3 gap-2 py-1.5 text-sm">
      <dt className="text-gray-500">{label}</dt>
      <dd className="col-span-2">{value || "—"}</dd>
    </div>
  );

  return (
    <>
      <Link href="/admin/candidates" className="text-sm text-blue-700 hover:underline">
        ← All candidates
      </Link>
      <div className="mt-3 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{fullName(c)}</h1>
          <p className="text-sm text-gray-600">
            Owner: <strong>{c.owner_id ? name(c.owner_id) : "Unclaimed"}</strong> · source {c.source}
            {c.user_id ? " · has a login" : ""}
          </p>
        </div>
        {resumeUrl && (
          <a href={resumeUrl} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50">
            Download resume
          </a>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Profile</h2>
            <dl className="divide-y divide-gray-100">
              {row("Email", c.email)}
              {row("Phone", c.phone)}
              {row("LinkedIn", c.linkedin_url && <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">{c.linkedin_url}</a>)}
              {row("Location", `${c.location ?? "—"}${c.willing_to_relocate ? " · open to relocate" : ""}`)}
              {row("Visa", c.visa)}
              {row("Work types", c.work_types?.join(", "))}
              {row("Experience", c.experience_years != null ? `${c.experience_years} years` : null)}
              {row("Primary skill", c.primary_skill)}
              {row("Skills", <Tags items={c.skills ?? []} />)}
              {row("Expected rate", c.expected_rate != null ? formatRate(c.expected_rate) : null)}
              {row("Available from", c.available_from)}
              {row("Summary", c.summary && <span className="whitespace-pre-wrap">{c.summary}</span>)}
            </dl>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Submissions</h2>
            <table className="min-w-full text-sm">
              <thead className="text-left text-gray-500">
                <tr>
                  <th className="py-1 font-medium">Job / vendor</th>
                  <th className="py-1 font-medium">Recruiter</th>
                  <th className="py-1 font-medium">Pay / bill / margin</th>
                  <th className="py-1 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(subs ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="py-1.5">
                      <Link href={`/admin/submissions/${s.id}`} className="text-blue-700 hover:underline">
                        {s.jobs?.title ?? "—"}
                      </Link>
                      <div className="text-xs text-gray-500">{s.jobs?.vendor_companies?.name}</div>
                    </td>
                    <td className="py-1.5">{name(s.recruiter_id)}</td>
                    <td className="py-1.5">
                      {formatRate(s.pay_rate)} / {formatRate(s.bill_rate)} / {formatRate(s.margin)}
                    </td>
                    <td className="py-1.5">
                      {s.status} <span className="text-xs text-gray-500">(RTR {s.rtr_status})</span>
                    </td>
                  </tr>
                ))}
                {!subs?.length && (
                  <tr>
                    <td colSpan={4} className="py-2 text-gray-500">No submissions.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Applications</h2>
            <ul className="divide-y divide-gray-100 text-sm">
              {(apps ?? []).map((a) => (
                <li key={a.id} className="flex justify-between py-1.5">
                  <span>{a.jobs?.title ?? "—"}</span>
                  <span className="text-gray-500">
                    {a.status} · {new Date(a.created_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
              {!apps?.length && <li className="py-1.5 text-gray-500">No applications.</li>}
            </ul>
          </section>

          <Notes entityType="candidate" entityId={c.id} path={`/admin/candidates/${c.id}`} />
        </div>

        <div className="space-y-6">
          <ReassignForm candidateId={c.id} ownerId={c.owner_id} recruiters={activeRecruiters} />
          <section className="rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Ownership history</h2>
            <ul className="space-y-2 text-sm">
              {(history ?? []).map((h) => (
                <li key={h.id}>
                  <div>
                    {name(h.from_owner)} → <strong>{h.to_owner ? name(h.to_owner) : "Unclaimed"}</strong>
                  </div>
                  <div className="text-xs text-gray-500">
                    {new Date(h.created_at).toLocaleString()} · by {name(h.changed_by)}
                    {h.reason ? ` · ${h.reason}` : ""}
                  </div>
                </li>
              ))}
              {!history?.length && <li className="text-gray-500">No ownership changes yet.</li>}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
