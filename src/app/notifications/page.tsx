import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/AppShell";
import { clearRead, markAllRead } from "./actions";

export default async function NotificationsPage() {
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, title, body, link, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const items = data ?? [];

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Notifications" />
        <div className="flex gap-2">
          <form action={markAllRead}>
            <button className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">
              Mark all read
            </button>
          </form>
          <form action={clearRead}>
            <button className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50">
              Clear read
            </button>
          </form>
        </div>
      </div>
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
        {items.map((n) => (
          <li key={n.id}>
            <a
              href={`/notifications/open/${n.id}`}
              className={`block px-4 py-3 hover:bg-gray-50 ${n.read_at ? "text-gray-500" : ""}`}
            >
              <div className="flex items-start justify-between gap-4">
                <span className={n.read_at ? "" : "font-semibold"}>
                  {!n.read_at && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-blue-600" />}
                  {n.title}
                </span>
                <span className="shrink-0 text-xs text-gray-500">{new Date(n.created_at).toLocaleString()}</span>
              </div>
              {n.body && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{n.body}</p>}
            </a>
          </li>
        ))}
        {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-gray-500">No notifications.</li>}
      </ul>
    </>
  );
}
