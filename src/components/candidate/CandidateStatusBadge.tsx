const STYLE: Record<string, string> = {
  Applied: "bg-gray-100 text-gray-700 ring-gray-500/20",
  "Under Review": "bg-amber-50 text-amber-700 ring-amber-600/20",
  Submitted: "bg-blue-50 text-blue-700 ring-blue-600/20",
  Interview: "bg-purple-50 text-purple-700 ring-purple-600/20",
  Selected: "bg-green-50 text-green-700 ring-green-600/20",
  "Not Selected": "bg-red-50 text-red-700 ring-red-600/20",
};

/** Candidate-facing status (from the my_applications view). */
export function CandidateStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STYLE[status] ?? STYLE.Applied}`}>
      {status}
    </span>
  );
}
