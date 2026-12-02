import Link from "next/link";
import { isRecruiterLike } from "@/lib/roles";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/AppShell";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Hit = { href: string; title: string; sub?: string };

/**
 * Global search, scoped by role. Every query runs as the signed-in user, so RLS (and the masked
 * views) decide what can be found: vendors only their jobs, candidates only the masked job board,
 * recruiters only their own candidates (+ masked unclaimed previews), admins everything.
 */
export default async function SearchPage({ searchParams }: Props) {
  const user = await requireUser();
  const raw = (await searchParams).q;
  const q = (typeof raw === "string" ? raw : "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  const supabase = await createClient();
  const like = `*${q}*`;
  const groups: { label: string; hits: Hit[] }[] = [];

  if (q.length >= 2) {
    const name = (c: { first_name: string; last_name: string }) => `${c.first_name} ${c.last_name}`.trim() || "(no name)";
    const candOr = `first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like},primary_skill.ilike.${like}`;
    const jobOr = `title.ilike.${like},description.ilike.${like},location.ilike.${like}`;

    if (user.role === "admin" || isRecruiterLike(user.role)) {
      const base = user.role === "admin" ? "/admin" : "/recruiter";
      const [cands, jobs] = await Promise.all([
        supabase.from("candidates").select("id, first_name, last_name, primary_skill, email").or(candOr).limit(25),
        supabase
          .from("jobs")
          .select("id, title, status, end_client, vendor_companies(name)")
          .or(`${jobOr},end_client.ilike.${like}`)
          .limit(25)
          .returns<{ id: string; title: string; status: string; end_client: string | null; vendor_companies: { name: string } | null }[]>(),
      ]);
      groups.push({
        label: user.role === "admin" ? "Candidates" : "My candidates",
        hits: (cands.data ?? []).map((c) => ({ href: `${base}/candidates/${c.id}`, title: name(c), sub: [c.primary_skill, c.email].filter(Boolean).join(" · ") })),
      });
      groups.push({
        label: "Jobs",
        hits: (jobs.data ?? []).map((j) => ({
          href: `${base}/jobs/${j.id}`,
          title: j.title,
          sub: `${j.vendor_companies?.name ?? "—"} · ${j.end_client ?? "—"} · ${j.status}`,
        })),
      });
      if (user.role === "manager" || user.role === "admin") {
        const { data } = await supabase
          .from("unclaimed_candidates")
          .select("id, primary_skill, experience_years, visa, location")
          .ilike("primary_skill", like.replace(/\*/g, "%"))
          .limit(25);
        groups.push({
          label: "Unclaimed (masked)",
          hits: (data ?? []).map((c) => ({
            href: user.role === "admin" ? "/admin/unclaimed" : "/recruiter/unclaimed",
            title: c.primary_skill ?? "Candidate",
            sub: `${c.experience_years ?? "—"} yrs · ${c.visa ?? "—"} · ${c.location ?? "—"}`,
          })),
        });
      } else {
        const [vendors, users] = await Promise.all([
          supabase.from("vendor_companies").select("id, name, status").ilike("name", `%${q}%`).limit(25),
          supabase.from("profiles").select("id, full_name, email, role").or(`full_name.ilike.${like},email.ilike.${like}`).limit(25),
        ]);
        groups.push({ label: "Vendor companies", hits: (vendors.data ?? []).map((v) => ({ href: "/admin/vendors", title: v.name, sub: v.status })) });
        groups.push({
          label: "Users",
          hits: (users.data ?? []).map((u) => ({ href: `/admin/users?role=${u.role}`, title: u.full_name || u.email, sub: `${u.email} · ${u.role}` })),
        });
      }
    } else if (user.role === "vendor") {
      const { data } = await supabase.from("jobs").select("id, title, status, location").or(`${jobOr},end_client.ilike.${like}`).limit(50);
      groups.push({ label: "My jobs", hits: (data ?? []).map((j) => ({ href: `/vendor/jobs/${j.id}`, title: j.title, sub: `${j.location ?? "—"} · ${j.status}` })) });
    } else {
      const { data } = await supabase.from("job_board").select("id, title, location, work_mode").or(jobOr).limit(50);
      groups.push({ label: "Open jobs", hits: (data ?? []).map((j) => ({ href: `/candidate/jobs/${j.id}`, title: j.title, sub: `${j.location ?? "—"} · ${j.work_mode}` })) });
    }
  }

  return (
    <>
      <PageHeader title="Search" />
      <form className="mb-6 flex gap-2">
        <input name="q" defaultValue={q} autoFocus placeholder="Search…" className="w-full max-w-lg rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white">Search</button>
      </form>
      {q.length > 0 && q.length < 2 && <p className="text-sm text-gray-500">Type at least 2 characters.</p>}
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.label}>
            <h2 className="mb-2 font-semibold">
              {g.label} <span className="text-sm font-normal text-gray-500">({g.hits.length})</span>
            </h2>
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
              {g.hits.map((h, i) => (
                <li key={h.href + i}>
                  <Link href={h.href} className="block px-4 py-2 hover:bg-gray-50">
                    <span className="font-medium text-blue-700">{h.title}</span>
                    {h.sub && <span className="ml-2 text-sm text-gray-500">{h.sub}</span>}
                  </Link>
                </li>
              ))}
              {g.hits.length === 0 && <li className="px-4 py-2 text-sm text-gray-500">No matches.</li>}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
