import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/AppShell";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { CreateRecruiterForm } from "./CreateRecruiterForm";
import { setStaffRole, setUserStatus } from "./actions";
import { ResetAccessButton } from "./ResetAccessButton";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const ROLES: Role[] = ["manager", "recruiter", "vendor", "candidate", "admin"];

export default async function AdminUsersPage({ searchParams }: Props) {
  const me = await requireRole("admin");
  const params = await searchParams;
  const roleFilter = ROLES.includes(params.role as Role) ? (params.role as Role) : null;

  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select("id, full_name, email, phone, role, status, created_at, vendor_companies(name)")
    .order("created_at", { ascending: false })
    .limit(500);
  if (roleFilter) query = query.eq("role", roleFilter);
  const { data: users, error } = await query;

  return (
    <>
      <PageHeader title="Users" description="Create recruiters and bench sales managers, change their role, block or unblock any account, and give anyone a one-time sign-in link (Reset access)." />
      <div className="mb-8">
        <CreateRecruiterForm />
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <FilterLink href="/admin/users" active={!roleFilter} label="All" />
        {ROLES.map((r) => (
          <FilterLink key={r} href={`/admin/users?role=${r}`} active={roleFilter === r} label={ROLE_LABEL[r]} />
        ))}
      </div>

      {error && <p className="text-sm text-red-600">Could not load users.</p>}

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Email</th>
              <th className="px-4 py-2 font-medium">Phone</th>
              <th className="px-4 py-2 font-medium">Role</th>
              <th className="px-4 py-2 font-medium">Company</th>
              <th className="px-4 py-2 font-medium">Joined</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {(users ?? []).map((u) => {
              const company = Array.isArray(u.vendor_companies)
                ? u.vendor_companies[0]?.name
                : (u.vendor_companies as { name: string } | null)?.name;
              const canToggle = u.role !== "admin" && u.id !== me.id;
              return (
                <tr key={u.id}>
                  <td className="px-4 py-2">{u.full_name || "—"}</td>
                  <td className="px-4 py-2">{u.email}</td>
                  <td className="px-4 py-2">{u.phone || "—"}</td>
                  <td className="px-4 py-2">{ROLE_LABEL[u.role as Role]}</td>
                  <td className="px-4 py-2">{company || "—"}</td>
                  <td className="px-4 py-2">{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded px-2 py-0.5 text-xs ${
                        u.status === "active" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="space-y-1 px-4 py-2 text-right align-top">
                    {canToggle && u.status === "active" && <ResetAccessButton userId={u.id} />}
                    {(u.role === "recruiter" || u.role === "manager") && u.status === "active" && (
                      <form action={setStaffRole}>
                        <input type="hidden" name="user_id" value={u.id} />
                        <input type="hidden" name="role" value={u.role === "manager" ? "recruiter" : "manager"} />
                        <button type="submit" className="text-blue-600 hover:underline">
                          {u.role === "manager" ? "Make recruiter" : "Make manager"}
                        </button>
                      </form>
                    )}
                    {canToggle && (
                      <form action={setUserStatus}>
                        <input type="hidden" name="user_id" value={u.id} />
                        <input
                          type="hidden"
                          name="status"
                          value={u.status === "active" ? "blocked" : "active"}
                        />
                        <button
                          type="submit"
                          className={u.status === "active" ? "text-red-600 hover:underline" : "text-green-700 hover:underline"}
                        >
                          {u.status === "active" ? "Block" : "Unblock"}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {users?.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-500">
                  No users yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`rounded-full border px-3 py-1 ${
        active ? "border-blue-700 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700"
      }`}
    >
      {label}
    </Link>
  );
}
