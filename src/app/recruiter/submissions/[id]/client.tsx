"use client";

import { useActionState } from "react";
import { ActionForm, Field, FormAlert, SubmitButton } from "@/components/ui";
import { addInterview, savePlacement, uploadRtr } from "../actions";

/** Opens the Gmail draft and downloads the resume in one click (popup-safe: both in the click handler). */
export function SendToVendorButtons({
  gmailUrl,
  mailtoUrl,
  resumeUrl,
}: {
  gmailUrl: string;
  mailtoUrl: string;
  resumeUrl: string | null;
}) {
  function downloadResume() {
    if (!resumeUrl) return;
    const a = document.createElement("a");
    a.href = resumeUrl;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          window.open(gmailUrl, "_blank", "noopener");
          downloadResume();
        }}
        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
      >
        Download resume &amp; open Gmail draft
      </button>
      <a
        href={mailtoUrl}
        onClick={downloadResume}
        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm hover:bg-gray-50"
      >
        Use default mail app
      </a>
      {resumeUrl && (
        <a href={resumeUrl} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm hover:bg-gray-50">
          Resume only
        </a>
      )}
    </div>
  );
}

export function RtrUploadForm({ submissionId }: { submissionId: string }) {
  const [state, action] = useActionState(uploadRtr, undefined);
  return (
    <ActionForm action={action} className="mt-3 space-y-2">
      <input type="hidden" name="submission_id" value={submissionId} />
      <p className="text-sm text-gray-600">Or upload the candidate&apos;s signed RTR (PDF/PNG/JPG):</p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" name="rtr" accept=".pdf,.png,.jpg,.jpeg" className="text-sm" required />
        <SubmitButton variant="secondary" pendingText="Uploading…">
          Upload signed RTR
        </SubmitButton>
      </div>
      <FormAlert state={state} />
    </ActionForm>
  );
}

export function InterviewForm({ submissionId, nextRound }: { submissionId: string; nextRound: number }) {
  const [state, action] = useActionState(addInterview, undefined);
  return (
    <ActionForm
      action={(fd) => {
        fd.set("tz_offset", String(new Date().getTimezoneOffset()));
        return action(fd);
      }}
      className="space-y-3"
    >
      <input type="hidden" name="submission_id" value={submissionId} />
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Round" name="round" type="number" min={1} defaultValue={nextRound} required />
        <Field label="Date & time (your timezone)" name="scheduled_at" type="datetime-local" required />
        <Field label="Mode" name="mode" placeholder="Video / Phone / Onsite" />
        <Field label="Interviewer" name="interviewer" placeholder="Client manager" />
      </div>
      <FormAlert state={state} />
      <SubmitButton pendingText="Scheduling…">Schedule interview</SubmitButton>
    </ActionForm>
  );
}

export function PlacementForm({
  submissionId,
  initial,
}: {
  submissionId: string;
  initial: { start_date: string | null; end_date: string | null; pay_rate: number | null; bill_rate: number | null };
}) {
  const [state, action] = useActionState(savePlacement, undefined);
  return (
    <ActionForm action={action} className="space-y-3">
      <input type="hidden" name="submission_id" value={submissionId} />
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Start date" name="start_date" type="date" defaultValue={initial.start_date ?? ""} />
        <Field label="End date" name="end_date" type="date" defaultValue={initial.end_date ?? ""} />
        <Field label="Pay rate ($/hr)" name="pay_rate" type="number" step="0.01" min={0} defaultValue={initial.pay_rate ?? ""} required />
        <Field label="Bill rate ($/hr)" name="bill_rate" type="number" step="0.01" min={0} defaultValue={initial.bill_rate ?? ""} required />
      </div>
      <FormAlert state={state} />
      <SubmitButton pendingText="Saving…">Save placement</SubmitButton>
    </ActionForm>
  );
}
