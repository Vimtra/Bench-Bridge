import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export type ActivityFilters = {
  actor?: string;
  action?: string;
  entity?: string;
  from?: string;
  to?: string;
  page: number;
};

const PAGE = 100;
const isUuid = (s?: string) => Boolean(s && /^[0-9a-f-]{36}$/i.test(s));
const isDate = (s?: string) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));

export function readActivityFilters(sp: Record<string, string | string[] | undefined>): ActivityFilters {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : undefined) || undefined;
  return {
    actor: s("actor"),
    action: s("action")?.replace(/[^a-z0-9_.]/gi, "").slice(0, 60) || undefined,
    entity: s("entity")?.replace(/[^a-z_]/gi, "").slice(0, 30) || undefined,
    from: s("from"),
    to: s("to"),
    page: Math.max(1, Number(s("page")) || 1),
  };
}

/**
 * Activity log table. RLS: admins see everything, everyone else only their own actions.
 * `basePath` is the page URL (filters are query params); `entityHref` builds links for entities.
 */
export async function ActivityLog({
  filters,
  basePath,
  showActorFilter,
  entityHref,
}: {
  filters: ActivityFilters;
  basePath: string;
  showActorFilter: boolean;
  entityHref: (type: string, id: string) => string | null;
}) {
  const supabase = await createClient();
  let q = supabase
    .from("activity_log")
    .select("id, actor_id, action, entity_type, entity_id, details, created_at")
    .order("created_at", { ascending: false })
    .range((filters.page - 1) * PAGE, filters.page * PAGE); // one extra row tells us there's a next page
  if (isUuid(filters.actor)) q = q.eq("actor_id", filters.actor!);
  if (filters.action) q = q.ilike("action", `${filters.action}%`);
  if (filters.entity) q = q.eq("entity_type", filters.entity);
  if (isDate(filters.from)) q = q.gte("created_at", filters.from!);
  if (isDate(filters.to)) q = q.lt("created_at", new Date(new Date(filters.to!).getTime() + 86400000).toISOString());

  const [{ data, error }, { data: people }] = await Promise.all([
    q,
    supabase.from("profiles").select("id, full_name, email, role").order("full_name"),
  ]);
  const rows = (data ?? []).slice(0, PAGE);
  const hasNext = (data ?? []).length > PAGE;
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const staff = (people ?? []).filter((p) => p.role !== "candidate");

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v && k !== "page") params.set(k, String(v));
    params.set("page", String(page));
    return `${basePath}?${params}`;
  };

  return (
    <>
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        {showActorFilter && (
          <select name="actor" defaultValue={filters.actor ?? ""} className="rounded-lg border border-gray-300 bg-white px-3 py-2">
            <option value="">Anyone</option>
            {staff.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.email} ({p.role})
              </option>
            ))}
          </select>
        )}
        <input name="action" defaultValue={filters.action ?? ""} placeholder="Action, e.g. job. or candidate.claimed" className="w-64 rounded-lg border border-gray-300 px-3 py-2" />
        <select name="entity" defaultValue={filters.entity ?? ""} className="rounded-lg border border-gray-300 bg-white px-3 py-2">
          <option value="">Any entity</option>
          {["candidate", "job", "submission", "application", "profile", "vendor_company", "interview", "placement", "settings"].map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
        <label className="text-gray-600">
          From <input type="date" name="from" defaultValue={filters.from ?? ""} className="rounded-lg border border-gray-300 px-2 py-1.5" />
        </label>
        <label className="text-gray-600">
          To <input type="date" name="to" defaultValue={filters.to ?? ""} className="rounded-lg border border-gray-300 px-2 py-1.5" />
        </label>
        <button className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white">Filter</button>
        <Link href={basePath} className="px-2 py-2 text-gray-600 hover:underline">
          Reset
        </Link>
      </form>
      {error && <p className="mb-2 text-sm text-red-600">Could not load the activity log.</p>}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-2 font-medium">When</th>
              <th className="px-4 py-2 font-medium">Who</th>
              <th className="px-4 py-2 font-medium">Action</th>
              <th className="px-4 py-2 font-medium">Entity</th>
              <th className="px-4 py-2 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => {
              const href = r.entity_type && r.entity_id ? entityHref(r.entity_type, r.entity_id) : null;
              const details = r.details && Object.keys(r.details).length ? JSON.stringify(r.details) : "";
              return (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-2 whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td>
                  <td className="px-4 py-2">{r.actor_id ? (who.get(r.actor_id) ?? "—") : "system"}</td>
                  <td className="px-4 py-2 font-mono text-xs">{r.action}</td>
                  <td className="px-4 py-2">
                    {r.entity_type ?? "—"}
                    {href && (
                      <>
                        {" "}
                        <Link href={href} className="text-blue-700 hover:underline">
                          open
                        </Link>
                      </>
                    )}
                  </td>
                  <td className="max-w-md truncate px-4 py-2 font-mono text-xs text-gray-600" title={details}>
                    {details}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Nothing logged for these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex justify-between text-sm">
        {filters.page > 1 ? <Link href={pageHref(filters.page - 1)} className="text-blue-700 hover:underline">← Newer</Link> : <span />}
        {hasNext && <Link href={pageHref(filters.page + 1)} className="text-blue-700 hover:underline">Older →</Link>}
      </div>
    </>
  );
}
