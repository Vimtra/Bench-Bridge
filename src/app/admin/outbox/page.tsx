import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/AppShell";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function EmailOutboxPage({ searchParams }: Props) {
  await requireRole("admin");
  const { to } = await searchParams;
  const toFilter = typeof to === "string" ? to.trim().slice(0, 200) : "";
  const supabase = await createClient(); // RLS: admin only
  let q = supabase
    .from("email_outbox")
    .select("id, to_email, subject, body, sent_at, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (toFilter) q = q.ilike("to_email", `%${toFilter.replace(/[%_]/g, "")}%`);
  const { data } = await q;
  const delivering = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

  return (
    <>
      <PageHeader
        title={delivering ? "Email outbox" : "Email outbox (test inbox)"}
        description={
          delivering
            ? `Every email BenchBridge sends. Delivered through Resend, up to ${process.env.EMAIL_DAILY_LIMIT || 50} a day; over that they stay here as "not sent".`
            : "Emails BenchBridge would send. Nothing is delivered: set RESEND_API_KEY and EMAIL_FROM to turn on delivery."
        }
      />
      <form className="mb-4 flex gap-2 text-sm">
        <input name="to" defaultValue={toFilter} placeholder="Filter by recipient" className="w-72 rounded-lg border border-gray-300 px-3 py-2" />
        <button className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white">Filter</button>
      </form>
      <div className="space-y-2">
        {(data ?? []).map((m) => (
          <details key={m.id} className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm">
            <summary className="flex cursor-pointer flex-wrap justify-between gap-2">
              <span>
                <strong>{m.subject}</strong> <span className="text-gray-500">→ {m.to_email}</span>
              </span>
              <span className="text-xs text-gray-500">
                {new Date(m.created_at).toLocaleString()} · {m.sent_at ? "sent" : delivering ? "not sent" : "not sent (test)"}
              </span>
            </summary>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-gray-700">{m.body}</pre>
          </details>
        ))}
        {!data?.length && <p className="text-sm text-gray-500">No emails yet.</p>}
      </div>
    </>
  );
}
