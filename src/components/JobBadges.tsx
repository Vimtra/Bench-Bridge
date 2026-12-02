import { JOB_STATUS_LABEL, type JobStatus } from "@/lib/constants";

const STATUS_STYLE: Record<JobStatus, string> = {
  open: "bg-green-50 text-green-700 ring-green-600/20",
  on_hold: "bg-amber-50 text-amber-700 ring-amber-600/20",
  filled: "bg-blue-50 text-blue-700 ring-blue-600/20",
  closed: "bg-gray-100 text-gray-600 ring-gray-500/20",
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[status]}`}>
      {JOB_STATUS_LABEL[status]}
    </span>
  );
}

export function Tags({ items, empty = "—" }: { items: string[]; empty?: string }) {
  if (!items.length) return <span className="text-gray-400">{empty}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((t) => (
        <span key={t} className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 ring-1 ring-gray-200 ring-inset">
          {t}
        </span>
      ))}
    </span>
  );
}
