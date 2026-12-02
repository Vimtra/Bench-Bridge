import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WORK_MODE_LABEL, formatRate, type WorkMode } from "@/lib/constants";
import { getSettings, renderTemplate } from "@/lib/settings";
import { fullName, resumeDownloadUrl, type Candidate } from "@/lib/candidates";
import {
  PIPELINE_STEPS,
  gmailComposeUrl,
  mailtoUrl,
  rateText,
  rtrFileUrl,
  rtrGiven,
  type Submission,
} from "@/lib/submissions";
import { Notes } from "@/components/notes/Notes";
import { SubmitButton } from "@/components/ui";
import { LocalTime } from "@/components/LocalTime";
import { SubmissionStatusBadge } from "@/components/SubmissionStatusBadge";
import { markSent, resendRtr, setSubmissionStatus, updateInterview } from "../actions";
import { InterviewForm, PlacementForm, RtrUploadForm, SendToVendorButtons } from "./client";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
type Job = {
  id: string;
  title: string;
  status: string;
  end_client: string | null;
  location: string | null;
  work_mode: WorkMode;
  max_bill_rate: number | null;
  contact_email: string | null;
  vendor_companies: { name: string } | null;
};
type Interview = {
  id: string;
  round: number;
  scheduled_at: string | null;
  mode: string | null;
  interviewer: string | null;
  feedback: string | null;
  result: string;
};
type Placement = { start_date: string | null; end_date: string | null; pay_rate: number | null; bill_rate: number | null; margin: number | null };

export default async function SubmissionPage({ params, searchParams }: Props) {
  const user = await requireRole("recruiter");
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();

  const { data: s } = await supabase.from("submissions").select("*").eq("id", id).maybeSingle<Submission>();
  if (!s) notFound();
  const [{ data: c }, { data: job }, { data: interviews }, { data: placement }, settings] = await Promise.all([
    supabase.from("candidates").select("*").eq("id", s.candidate_id).maybeSingle<Candidate>(),
    supabase
      .from("jobs")
      .select("id, title, status, end_client, location, work_mode, max_bill_rate, contact_email, vendor_companies(name)")
      .eq("id", s.job_id)
      .maybeSingle<Job>(),
    supabase.from("interviews").select("*").eq("submission_id", s.id).order("round").returns<Interview[]>(),
    supabase.from("placements").select("*").eq("submission_id", s.id).maybeSingle<Placement>(),
    getSettings(),
  ]);
  if (!job) notFound();

  const name = c ? fullName(c) : "(candidate reassigned)";
  const [resumeUrl, rtrUrl] = await Promise.all([
    c ? resumeDownloadUrl(c.resume_path, `${name.replace(/\s+/g, "_")}_Resume`) : null,
    rtrFileUrl(s.rtr_file_path),
  ]);

  const subject = `Submission: ${name} for ${job.title}`;
  const body = renderTemplate(settings.vendor_email_template, {
    company: settings.company_name,
    candidate_name: name,
    job_title: job.title,
    pay_rate: rateText(s.pay_rate),
    bill_rate: rateText(s.bill_rate),
    recruiter_name: user.fullName,
    summary: c?.summary,
    skills: c?.skills.join(", "),
    experience: c?.experience_years,
    visa: c?.visa,
    location: c?.location,
    availability: c?.available_from ? new Date(c.available_from).toLocaleDateString() : "Immediate",
  });
  const to = job.contact_email ?? "";
  const ready = s.status === "rtr_pending" && rtrGiven(s);
  const sent = !["rtr_pending", "rtr_declined"].includes(s.status);

  return (
    <>
      <Link href="/recruiter/submissions" className="text-sm text-blue-700 hover:underline">
        ← Submissions
      </Link>
      {sp.created && (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Submission created and RTR requested from the candidate.
        </p>
      )}
      {sp.resent && <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">RTR request sent again.</p>}
      {sp.error && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {sp.error === "rtr" ? "RTR is required before sending." : "Could not change the status."}
        </p>
      )}

      <div className="mt-4 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {c ? (
              <Link href={`/recruiter/candidates/${c.id}`} className="hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}{" "}
            → {job.title}
          </h1>
          <p className="text-sm text-gray-600">
            {job.vendor_companies?.name} · client {job.end_client || "—"} · {job.location || "—"} ·{" "}
            {WORK_MODE_LABEL[job.work_mode]} · job {job.status}
          </p>
        </div>
        <SubmissionStatusBadge status={s.status} rtrStatus={s.rtr_status} />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Box label="Pay rate" value={formatRate(s.pay_rate)} />
        <Box label="Bill rate" value={formatRate(s.bill_rate)} sub={`vendor max ${formatRate(job.max_bill_rate)}`} />
        <Box label="Margin" value={formatRate(s.margin)} />
        <Box label="Submitted" value={s.submitted_at ? new Date(s.submitted_at).toLocaleDateString() : "—"} />
      </div>
      {s.dup_override_reason && (
        <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Same-client override: {s.dup_override_reason}
        </p>
      )}

      {/* Step 1: RTR */}
      <Step n={1} title="Right to represent (RTR)" done={rtrGiven(s)}>
        {s.rtr_status === "accepted" && (
          <p className="text-sm text-green-800">
            Accepted by the candidate on {s.rtr_at && <LocalTime iso={s.rtr_at} />}
            {s.rtr_ip ? ` from IP ${s.rtr_ip}` : ""}.
          </p>
        )}
        {s.rtr_status === "uploaded" && (
          <p className="text-sm text-green-800">
            Signed RTR uploaded{s.rtr_at && <> on <LocalTime iso={s.rtr_at} /></>}.{" "}
            {rtrUrl && (
              <a href={rtrUrl} target="_blank" rel="noreferrer" className="text-blue-700 underline">
                View file
              </a>
            )}
          </p>
        )}
        {s.rtr_status === "declined" && <p className="text-sm text-red-700">The candidate declined representation for this job.</p>}
        {s.rtr_status === "pending" && s.status === "rtr_pending" && (
          <>
            <p className="text-sm text-gray-700">
              Waiting for {name} to approve representation at {formatRate(s.pay_rate)}.{" "}
              {c?.user_id ? "They see it on their My applications page." : "They don't have a login, so the request went by email."}
            </p>
            <form action={resendRtr} className="mt-2">
              <input type="hidden" name="submission_id" value={s.id} />
              <SubmitButton variant="secondary" pendingText="Sending…">
                Resend RTR request
              </SubmitButton>
            </form>
            <RtrUploadForm submissionId={s.id} />
          </>
        )}
      </Step>

      {/* Step 2: send to vendor */}
      <Step n={2} title="Send to vendor" done={sent}>
        {sent ? (
          <p className="text-sm text-gray-700">
            Sent to {to || "the vendor"}
            {s.submitted_at && <> on <LocalTime iso={s.submitted_at} /></>}.
          </p>
        ) : ready ? (
          <div className="space-y-3 text-sm">
            {!to && <p className="text-red-700">This job has no contact email. Ask the vendor to add one.</p>}
            {!resumeUrl && <p className="text-red-700">The candidate has no resume on file.</p>}
            <p className="text-gray-700">
              This opens a Gmail draft to <strong>{to || "—"}</strong> with the subject and body filled in, and downloads the
              resume. <strong>Drag the downloaded resume into the draft</strong>, then send it from your Gmail.
            </p>
            <SendToVendorButtons
              gmailUrl={gmailComposeUrl(to, subject, body)}
              mailtoUrl={mailtoUrl(to, subject, body)}
              resumeUrl={resumeUrl}
            />
            <details className="text-gray-600">
              <summary className="cursor-pointer">Preview email</summary>
              <pre className="mt-2 whitespace-pre-wrap rounded bg-gray-50 p-3 text-xs">
                Subject: {subject}
                {"\n\n"}
                {body}
              </pre>
            </details>
            <form action={markSent}>
              <input type="hidden" name="submission_id" value={s.id} />
              <SubmitButton pendingText="Saving…">I&apos;ve sent it, mark as Submitted</SubmitButton>
            </form>
          </div>
        ) : (
          <p className="text-sm text-gray-500">Available once the RTR is accepted or uploaded.</p>
        )}
      </Step>

      {/* Step 3: pipeline */}
      <Step n={3} title="Pipeline" done={["selected", "rejected", "withdrawn"].includes(s.status)}>
        <div className="flex flex-wrap gap-2">
          {PIPELINE_STEPS.map((p) => {
            const disabled = s.status === p.value || (!sent && p.value !== "withdrawn") || s.status === "rtr_declined";
            return (
              <form key={p.value} action={setSubmissionStatus}>
                <input type="hidden" name="submission_id" value={s.id} />
                <input type="hidden" name="status" value={p.value} />
                <button
                  disabled={disabled}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${
                    s.status === p.value ? "border-blue-700 bg-blue-600 text-white" : "border-gray-300 bg-white hover:bg-gray-50"
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {p.label}
                </button>
              </form>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-gray-500">
          The candidate sees: Submitted / Interview / Selected / Not Selected. Selecting enough candidates marks the job Filled.
        </p>
      </Step>

      {sent && (
        <section className="mb-6 rounded-lg border border-gray-200 bg-white p-5">
          <h2 className="mb-3 font-semibold">Interviews</h2>
          <ul className="mb-4 divide-y divide-gray-100 text-sm">
            {(interviews ?? []).map((i) => (
              <li key={i.id} className="py-3">
                <p className="font-medium">
                  Round {i.round} · {i.scheduled_at ? <LocalTime iso={i.scheduled_at} /> : "—"}
                  {i.mode ? ` · ${i.mode}` : ""}
                  {i.interviewer ? ` · ${i.interviewer}` : ""}
                </p>
                <form action={updateInterview} className="mt-2 flex flex-wrap items-start gap-2">
                  <input type="hidden" name="submission_id" value={s.id} />
                  <input type="hidden" name="interview_id" value={i.id} />
                  <select name="result" defaultValue={i.result} className="rounded-lg border border-gray-300 bg-white px-2 py-1">
                    {["pending", "passed", "failed", "no_show", "cancelled"].map((r) => (
                      <option key={r} value={r}>
                        {r.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                  <input
                    name="feedback"
                    defaultValue={i.feedback ?? ""}
                    placeholder="Feedback"
                    className="min-w-64 flex-1 rounded-lg border border-gray-300 px-2 py-1"
                  />
                  <button className="rounded-lg border border-gray-300 px-3 py-1 hover:bg-gray-50">Save</button>
                </form>
              </li>
            ))}
            {!interviews?.length && <li className="py-2 text-gray-500">No interviews yet.</li>}
          </ul>
          {["submitted", "interview"].includes(s.status) && (
            <InterviewForm submissionId={s.id} nextRound={(interviews?.length ?? 0) + 1} />
          )}
        </section>
      )}

      {s.status === "selected" && (
        <section className="mb-6 rounded-lg border border-green-200 bg-green-50/40 p-5">
          <h2 className="mb-1 font-semibold">Placement</h2>
          <p className="mb-3 text-sm text-gray-600">
            Margin: <strong>{formatRate(placement?.margin ?? s.margin)}</strong>
          </p>
          <PlacementForm
            submissionId={s.id}
            initial={{
              start_date: placement?.start_date ?? null,
              end_date: placement?.end_date ?? null,
              pay_rate: placement?.pay_rate ?? s.pay_rate,
              bill_rate: placement?.bill_rate ?? s.bill_rate,
            }}
          />
        </section>
      )}

      <Notes entityType="submission" entityId={s.id} path={`/recruiter/submissions/${s.id}`} />
    </>
  );
}

function Box({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className="mb-4 rounded-lg border border-gray-200 bg-white p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
            done ? "bg-green-600 text-white" : "bg-gray-200 text-gray-700"
          }`}
        >
          {done ? "✓" : n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}
