import { BriefcaseBusiness } from "lucide-react";
import { getPublicJob } from "@/lib/applications";
import { WORK_MODE_LABEL } from "@/lib/constants";

/** "You're applying for …" banner on sign-in / sign-up when the visitor came from a shared job link. */
export async function ApplyContext({ next }: { next: string }) {
  const id = next.match(/^\/jobs\/([0-9a-f-]{36})\/apply(?:\?ref=[0-9a-f-]{36})?$/i)?.[1];
  const job = id ? await getPublicJob(id) : null;
  if (!job) return null;
  return (
    <div className="mb-6 flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">
      <BriefcaseBusiness className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden />
      <div>
        <p className="text-blue-900">You&apos;re applying for</p>
        <p className="font-semibold text-gray-900">{job.title}</p>
        <p className="text-gray-600">
          {job.location || "Location flexible"} · {WORK_MODE_LABEL[job.work_mode]}
        </p>
        <p className="mt-1 text-xs text-blue-900">After you sign in, complete your profile and we&apos;ll send the application.</p>
      </div>
    </div>
  );
}
