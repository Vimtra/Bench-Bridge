export const SUBMISSION_STATUS_LABEL: Record<string, string> = {
  rtr_pending: "Awaiting RTR",
  rtr_declined: "RTR declined",
  submitted: "Submitted",
  interview: "Interview",
  selected: "Selected",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

const STYLE: Record<string, string> = {
  rtr_pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
  ready: "bg-sky-50 text-sky-700 ring-sky-600/20",
  rtr_declined: "bg-red-50 text-red-700 ring-red-600/20",
  submitted: "bg-blue-50 text-blue-700 ring-blue-600/20",
  interview: "bg-purple-50 text-purple-700 ring-purple-600/20",
  selected: "bg-green-50 text-green-700 ring-green-600/20",
  rejected: "bg-red-50 text-red-700 ring-red-600/20",
  withdrawn: "bg-gray-100 text-gray-600 ring-gray-500/20",
};

/** Internal (staff) submission status. Pass rtrStatus so an accepted RTR reads "Ready to send". */
export function SubmissionStatusBadge({ status, rtrStatus }: { status: string; rtrStatus?: string }) {
  const ready = status === "rtr_pending" && (rtrStatus === "accepted" || rtrStatus === "uploaded");
  const key = ready ? "ready" : status;
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        STYLE[key] ?? STYLE.withdrawn
      }`}
    >
      {ready ? "Ready to send" : (SUBMISSION_STATUS_LABEL[status] ?? status)}
    </span>
  );
}
