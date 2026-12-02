import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { VISA_TYPES, formatRate } from "@/lib/constants";
import { fullName, type Candidate } from "@/lib/candidates";
import { PageHeader } from "@/components/AppShell";
import { Tags } from "@/components/JobBadges";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function MyBenchPage({ searchParams }: Props) {
  await requireRole("recruiter");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const visa = VISA_TYPES.includes(sp.visa as (typeof VISA_TYPES)[number]) ? String(sp.visa) : "";

  const supabase = await createClient();
  // RLS: only candidates I own. A bench is small, so text search runs here (covers the skills array too).
  let query = supabase.from("candidates").select("*").order("updated_at", { ascending: false }).limit(2000);
  if (visa) query = query.eq("visa", visa);
  const { data } = await query.returns<Candidate[]>();
  const needle = q.toLowerCase();
  const rows = (data ?? []).filter(
    (c) =>
      !needle ||
      [c.first_name, c.last_name, `${c.first_name} ${c.last_name}`, c.email, c.phone, c.primary_skill, c.location, ...c.skills]
        .some((v) => v?.toLowerCase().includes(needle)),
  );

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="My bench" description="Candidates you own. Only you (and the admin) can see their details." />
        <Link
          href="/recruiter/candidates/new"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          + Add candidate
        </Link>
      </div>

      <form className="mb-4 flex flex-wrap gap-2" action="/recruiter/candidates">
        <input
          name="q"
          defaultValue={q}
          placeholder="Name, email, skill, location…"
          className="w-64 rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <select name="visa" defaultValue={visa} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
          <option value="">Any visa</option>
          {VISA_TYPES.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Filter</button>
      </form>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Role / skills</th>
              <th className="px-4 py-2 font-medium">Exp</th>
              <th className="px-4 py-2 font-medium">Visa</th>
              <th className="px-4 py-2 font-medium">Location</th>
              <th className="px-4 py-2 font-medium">Rate</th>
              <th className="px-4 py-2 font-medium">Available</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((c) => (
              <tr key={c.id} className="align-top hover:bg-gray-50">
                <td className="px-4 py-2">
                  <Link href={`/recruiter/candidates/${c.id}`} className="font-medium text-blue-700 hover:underline">
                    {fullName(c)}
                  </Link>
                  {!c.resume_path && <p className="text-xs text-red-600">No resume</p>}
                </td>
                <td className="px-4 py-2">
                  <p>{c.primary_skill || "—"}</p>
                  <Tags items={c.skills.slice(0, 6)} empty="" />
                </td>
                <td className="px-4 py-2">{c.experience_years ?? "—"}</td>
                <td className="px-4 py-2">{c.visa || "—"}</td>
                <td className="px-4 py-2">{c.location || "—"}</td>
                <td className="px-4 py-2">{formatRate(c.expected_rate)}</td>
                <td className="px-4 py-2">{c.available_from ? new Date(c.available_from).toLocaleDateString() : "—"}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                  {q || visa ? "No candidates match." : "Your bench is empty. Claim candidates or add your own."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
