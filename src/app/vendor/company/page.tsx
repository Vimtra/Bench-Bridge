import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/AppShell";
import { CompanyForm, InviteForm, NewLinkButton } from "./forms";

export default async function VendorCompanyPage() {
  const user = await requireRole("vendor");
  const supabase = await createClient();

  // RLS: own company only, and only colleagues from it.
  const [{ data: company }, { data: team }] = await Promise.all([
    supabase.from("vendor_companies").select("id, name, website").maybeSingle(),
    supabase
      .from("profiles")
      .select("id, full_name, email, phone, status, created_at")
      .eq("role", "vendor")
      .order("created_at"),
  ]);

  if (!company) {
    return (
      <>
        <PageHeader title="Company" />
        <p className="text-sm text-red-700">Your company account is not active. Please contact us.</p>
      </>
    );
  }

  // Which colleagues haven't signed in yet (secret key; ids come from the RLS-limited list above).
  const members = team ?? [];
  const admin = createAdminClient();
  const signedIn = new Map(
    await Promise.all(
      members.map(async (m) => {
        const { data } = await admin.auth.admin.getUserById(m.id);
        return [m.id, Boolean(data?.user?.last_sign_in_at)] as const;
      }),
    ),
  );

  return (
    <>
      <PageHeader title="Company" description="Your company details and the colleagues who can manage its jobs." />
      <div className="space-y-8">
        <CompanyForm name={company.name} website={company.website} />

        <section>
          <h2 className="mb-3 font-semibold">Team ({members.length})</h2>
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Email</th>
                  <th className="px-4 py-2 font-medium">Phone</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {members.map((m) => {
                  const pending = !signedIn.get(m.id);
                  return (
                    <tr key={m.id} className="align-top">
                      <td className="px-4 py-2">
                        {m.full_name || "—"}
                        {m.id === user.id && <span className="ml-1 text-xs text-gray-500">(you)</span>}
                      </td>
                      <td className="px-4 py-2">{m.email}</td>
                      <td className="px-4 py-2">{m.phone || "—"}</td>
                      <td className="px-4 py-2">
                        {m.status === "blocked" ? (
                          <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">blocked</span>
                        ) : pending ? (
                          <span className="rounded bg-yellow-100 px-2 py-0.5 text-xs text-yellow-800">invited</span>
                        ) : (
                          <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800">active</span>
                        )}
                      </td>
                      <td className="max-w-md px-4 py-2">
                        {pending && m.status === "active" && m.id !== user.id && <NewLinkButton userId={m.id} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <InviteForm />
      </div>
    </>
  );
}
