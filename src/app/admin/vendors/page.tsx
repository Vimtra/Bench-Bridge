import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/AppShell";
import { setCompanyStatus } from "../users/actions";

export default async function AdminVendorsPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const [{ data: companies }, { data: members }, { data: jobs }] = await Promise.all([
    supabase.from("vendor_companies").select("id, name, website, status, created_at").order("name"),
    supabase.from("profiles").select("vendor_company_id").eq("role", "vendor"),
    supabase.from("jobs").select("vendor_company_id, status"),
  ]);
  const count = <T extends { vendor_company_id: string | null }>(rows: T[] | null, id: string, f?: (r: T) => boolean) =>
    (rows ?? []).filter((r) => r.vendor_company_id === id && (!f || f(r))).length;

  return (
    <>
      <PageHeader
        title="Vendor companies"
        description="Blocking a company blocks and signs out all of its users; their jobs stay but they can't sign in."
      />
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Company</th>
              <th className="px-4 py-2 text-right font-medium">Users</th>
              <th className="px-4 py-2 text-right font-medium">Jobs (open)</th>
              <th className="px-4 py-2 font-medium">Joined</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {(companies ?? []).map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2">
                  <div className="font-medium">{c.name}</div>
                  {c.website && (
                    <a href={c.website} target="_blank" rel="noreferrer" className="text-xs text-blue-700 hover:underline">
                      {c.website}
                    </a>
                  )}
                </td>
                <td className="px-4 py-2 text-right">{count(members, c.id)}</td>
                <td className="px-4 py-2 text-right">
                  {count(jobs, c.id)} ({count(jobs, c.id, (j) => j.status === "open")})
                </td>
                <td className="px-4 py-2">{new Date(c.created_at).toLocaleDateString()}</td>
                <td className="px-4 py-2">
                  <span
                    className={`rounded px-2 py-0.5 text-xs ${c.status === "active" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}
                  >
                    {c.status}
                  </span>
                </td>
                <td className="px-4 py-2 text-right">
                  <form action={setCompanyStatus}>
                    <input type="hidden" name="company_id" value={c.id} />
                    <input type="hidden" name="status" value={c.status === "active" ? "blocked" : "active"} />
                    <button
                      type="submit"
                      className={c.status === "active" ? "text-red-600 hover:underline" : "text-green-700 hover:underline"}
                    >
                      {c.status === "active" ? "Block company" : "Unblock company"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {!companies?.length && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  No vendor companies yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
