import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type OutgoingEmail = { to: string; subject: string; body: string; userId?: string | null };

/**
 * Every email is written to email_outbox (Admin → Email outbox) first. If RESEND_API_KEY and
 * EMAIL_FROM are set, it is then delivered through Resend and `sent_at` is filled in.
 *
 * Daily cap (EMAIL_DAILY_LIMIT, default 50): Resend's free plan allows 100 emails a day, and the
 * Supabase sign-up / sign-in / reset emails use the same Resend account. Over the cap, emails
 * stay in the outbox undelivered (the in-app notification still shows). Never throws.
 */
export async function sendEmails(emails: OutgoingEmail[]): Promise<void> {
  if (!emails.length) return;
  try {
    const admin = createAdminClient();
    const { data: rows, error } = await admin
      .from("email_outbox")
      .insert(emails.map((e) => ({ to_email: e.to, subject: e.subject, body: e.body, user_id: e.userId ?? null })))
      .select("id, to_email, subject, body");
    if (error) return console.error("email outbox insert failed", error.message);

    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!key || !from || !rows?.length) return; // outbox only (development / not configured)

    const limit = Number(process.env.EMAIL_DAILY_LIMIT) || 50;
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await admin
      .from("email_outbox")
      .select("id", { count: "exact", head: true })
      .not("sent_at", "is", null)
      .gte("sent_at", since);
    const room = Math.max(0, limit - (count ?? 0));
    if (room < rows.length) console.warn(`email daily cap reached: ${rows.length - room} email(s) left in the outbox`);

    const sent: string[] = [];
    await Promise.all(
      rows.slice(0, room).map(async (r) => {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [r.to_email], subject: r.subject, text: r.body }),
        });
        if (res.ok) sent.push(r.id);
        else console.error("email delivery failed", res.status, (await res.text()).slice(0, 300));
      }),
    );
    if (sent.length) await admin.from("email_outbox").update({ sent_at: new Date().toISOString() }).in("id", sent);
  } catch (e) {
    console.error("email delivery failed", e);
  }
}
