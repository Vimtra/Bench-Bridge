import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Submissions that actually went to a vendor. */
export const SENT_STATUSES = ["submitted", "interview", "selected", "rejected"] as const;

export type SubRow = {
  id: string;
  recruiter_id: string;
  job_id: string;
  status: string;
  submitted_at: string | null;
  created_at: string;
};
export type InterviewRow = { id: string; submission_id: string; scheduled_at: string | null; created_at: string };
export type PlacementRow = {
  id: string;
  submission_id: string;
  start_date: string | null;
  margin: number | null;
  created_at: string;
};

/**
 * Pipeline rows the caller may see (RLS: admin → everything, recruiter → own submissions).
 * Fine for an internal tool; switch to SQL aggregates if this grows past tens of thousands of rows.
 */
export async function loadPipeline() {
  const supabase = await createClient();
  const [subs, interviews, placements] = await Promise.all([
    supabase.from("submissions").select("id, recruiter_id, job_id, status, submitted_at, created_at").limit(20000),
    supabase.from("interviews").select("id, submission_id, scheduled_at, created_at").limit(20000),
    supabase.from("placements").select("id, submission_id, start_date, margin, created_at").limit(20000),
  ]);
  return {
    submissions: (subs.data ?? []) as SubRow[],
    interviews: (interviews.data ?? []) as InterviewRow[],
    placements: (placements.data ?? []) as PlacementRow[],
  };
}

export const isSent = (s: SubRow) => (SENT_STATUSES as readonly string[]).includes(s.status);
export const sentAt = (s: SubRow) => s.submitted_at ?? s.created_at;

export function startOfWeek(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday
  return x;
}
export function startOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function since(dates: (string | null | undefined)[], from: Date): number {
  const t = from.getTime();
  return dates.filter((d) => d && new Date(d).getTime() >= t).length;
}

/** Counts per week for the last `weeks` weeks (oldest first). */
export function weekly(dates: (string | null | undefined)[], weeks = 8): { label: string; count: number }[] {
  const start = startOfWeek();
  start.setDate(start.getDate() - 7 * (weeks - 1));
  const buckets = Array.from({ length: weeks }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + 7 * i);
    return { from: d.getTime(), label: `${d.getMonth() + 1}/${d.getDate()}`, count: 0 };
  });
  for (const raw of dates) {
    if (!raw) continue;
    const t = new Date(raw).getTime();
    for (let i = buckets.length - 1; i >= 0; i--) {
      if (t >= buckets[i].from) {
        buckets[i].count++;
        break;
      }
    }
  }
  return buckets.map(({ label, count }) => ({ label, count }));
}

/** Per-recruiter totals for a period. */
export function recruiterTotals(
  p: Awaited<ReturnType<typeof loadPipeline>>,
  from: Date | null,
): Map<string, { submissions: number; interviews: number; placements: number; margin: number }> {
  const t = from?.getTime() ?? 0;
  const after = (d: string | null | undefined) => Boolean(d) && new Date(d!).getTime() >= t;
  const subById = new Map(p.submissions.map((s) => [s.id, s]));
  const out = new Map<string, { submissions: number; interviews: number; placements: number; margin: number }>();
  const get = (id: string) => {
    if (!out.has(id)) out.set(id, { submissions: 0, interviews: 0, placements: 0, margin: 0 });
    return out.get(id)!;
  };
  for (const s of p.submissions) if (isSent(s) && after(sentAt(s))) get(s.recruiter_id).submissions++;
  for (const i of p.interviews) {
    const s = subById.get(i.submission_id);
    if (s && after(i.scheduled_at ?? i.created_at)) get(s.recruiter_id).interviews++;
  }
  for (const pl of p.placements) {
    const s = subById.get(pl.submission_id);
    if (s && after(pl.created_at)) {
      const r = get(s.recruiter_id);
      r.placements++;
      r.margin += Number(pl.margin ?? 0);
    }
  }
  return out;
}
