import { createClient } from "@/lib/supabase/server";
import { WORK_MODE_LABEL, formatRate, type WorkMode } from "@/lib/constants";
import { getSettings } from "@/lib/settings";
import { SubmitButton } from "@/components/ui";
import { respondRtr } from "../rtr-actions";

type RtrRequest = {
  submission_id: string;
  job_id: string;
  title: string;
  location: string | null;
  work_mode: WorkMode;
  duration: string | null;
  employment_types: string[];
  pay_rate: number | null;
  recruiter_name: string | null;
  created_at: string;
};

/** Pending representation requests (RTR) for the signed-in candidate. */
export async function RtrRequests() {
  const supabase = await createClient();
  const [{ data }, settings] = await Promise.all([
    supabase.from("my_rtr_requests").select("*").order("created_at", { ascending: false }).returns<RtrRequest[]>(),
    getSettings(),
  ]);
  if (!data?.length) return null;

  return (
    <section className="mb-6 rounded-lg border-2 border-yellow-300 bg-yellow-50 p-5">
      <h2 className="mb-1 font-semibold">Representation requests ({data.length})</h2>
      <p className="mb-4 text-sm text-gray-700">
        Your recruiter wants to submit you to these jobs. By accepting, you authorize <strong>{settings.company_name}</strong>{" "}
        to exclusively represent you for that role at the pay rate shown. Don&apos;t accept if another company has already
        submitted you to the same position.
      </p>
      <ul className="space-y-3">
        {data.map((r) => (
          <li key={r.submission_id} className="rounded-lg border border-yellow-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="text-sm">
                <p className="font-semibold">{r.title}</p>
                <p className="text-gray-600">
                  {r.location || "Location flexible"} · {WORK_MODE_LABEL[r.work_mode]}
                  {r.duration ? ` · ${r.duration}` : ""}
                  {r.employment_types.length ? ` · ${r.employment_types.join("/")}` : ""}
                </p>
                <p className="mt-1">
                  Pay rate: <strong>{formatRate(r.pay_rate)}</strong>
                  {r.recruiter_name ? ` · requested by ${r.recruiter_name}` : ""} ·{" "}
                  {new Date(r.created_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-2">
                <form action={respondRtr}>
                  <input type="hidden" name="submission_id" value={r.submission_id} />
                  <input type="hidden" name="accept" value="1" />
                  <SubmitButton pendingText="Saving…">I authorize</SubmitButton>
                </form>
                <form action={respondRtr}>
                  <input type="hidden" name="submission_id" value={r.submission_id} />
                  <input type="hidden" name="accept" value="0" />
                  <SubmitButton variant="secondary" pendingText="Saving…">
                    Decline
                  </SubmitButton>
                </form>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
