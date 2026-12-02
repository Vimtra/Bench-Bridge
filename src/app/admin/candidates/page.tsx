import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/AppShell";
import { Tags } from "@/components/JobBadges";
import { DownloadLink } from "@/components/DownloadLink";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminCandidatesPage({ searchParams }: Props) {
  await requireRole("admin");
  const sp = await searchParams;
  const owner = typeof sp.owner === "string" ? sp.owner : "";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";

  const supabase = await createClient();
  const { data: recruiters } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("role", ["recruiter", "manager"])
    .order("full_name");
  const names = new Map((recruiters ?? []).map((r) => [r.id, r.full_name]));

  let query = supabase
    .from("candidates")
    .select("id, first_name, last_name, email, phone, visa, location, skills, experience_years, owner_id, source, user_id, created_at")
    .order("created_at", { ascending: false })
    .limit(500);
  if (owner === "none") query = query.is("owner_id", null);
  else if (/^[0-9a-f-]{36}$/i.test(owner)) query = query.eq("owner_id", owner);
  if (q) {
    const s = q.replace(/[%,()*]/g, " ");
    query = query.or(
      `first_name.ilike.*${s}*,last_name.ilike.*${s}*,email.ilike.*${s}*,phone.ilike.*${s}*,primary_skill.ilike.*${s}*`,
    );
  }
  const { data: candidates, error } = await query;

  return (
    <>
      <PageHeader title="Candidates" description="Every candidate, with ownership. Open one to reassign or release it." />
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <input
          name="q"
          defaultValue={q}
          placeholder="Name, email, phone, primary skill"
          className="w-72 rounded-lg border border-gray-300 px-3 py-2"
        />
        <select name="owner" defaultValue={owner} className="rounded-lg border border-gray-300 bg-white px-3 py-2">
          <option value="">All owners</option>
          <option value="none">Unclaimed</option>
          {(recruiters ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.full_name}
            </option>
          ))}
        </select>
        <button className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white">Filter</button>
        <span className="ml-auto">
          <DownloadLink href="/admin/export/candidates">Export CSV</DownloadLink>
        </span>
      </form>
      {error && <p className="mb-2 text-sm text-red-600">Could not load candidates.</p>}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Contact</th>
              <th className="px-4 py-2 font-medium">Skills</th>
              <th className="px-4 py-2 font-medium">Visa / exp</th>
              <th className="px-4 py-2 font-medium">Owner</th>
              <th className="px-4 py-2 font-medium">Source</th>
              <th className="px-4 py-2 font-medium">Added</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {(candidates ?? []).map((c) => (
              <tr key={c.id} className="align-top">
                <td className="px-4 py-2">
                  <Link href={`/admin/candidates/${c.id}`} className="font-medium text-blue-700 hover:underline">
                    {`${c.first_name} ${c.last_name}`.trim() || "(no name)"}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  <div>{c.email || "—"}</div>
                  <div className="text-xs text-gray-500">{c.phone || ""}</div>
                </td>
                <td className="max-w-xs px-4 py-2">
                  <Tags items={c.skills ?? []} />
                </td>
                <td className="px-4 py-2">
                  {c.visa || "—"} · {c.experience_years ?? "—"} yrs
                </td>
                <td className="px-4 py-2">
                  {c.owner_id ? (
                    (names.get(c.owner_id) ?? "—")
                  ) : (
                    <span className="rounded bg-yellow-100 px-2 py-0.5 text-xs text-yellow-800">unclaimed</span>
                  )}
                </td>
                <td className="px-4 py-2">
                  {c.source}
                  {c.user_id ? " · has login" : ""}
                </td>
                <td className="px-4 py-2 whitespace-nowrap">{new Date(c.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
            {candidates?.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-500">
                  No candidates.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
