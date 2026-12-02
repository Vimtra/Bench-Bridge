import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BriefcaseBusiness, Clock, MapPin } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { cleanRef, getPublicJob } from "@/lib/applications";
import { WORK_MODE_LABEL, formatRate } from "@/lib/constants";
import { buttonClass } from "@/lib/styles";
import { Tags } from "@/components/JobBadges";

// Public, shareable job page (e.g. posted on LinkedIn by the bench sales team).
// No vendor, end client, bill rate or contact details are ever shown here.

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const job = await getPublicJob((await params).id);
  if (!job) return { title: "Job not found" };
  const summary = [job.location || "Location flexible", WORK_MODE_LABEL[job.work_mode], job.skills.slice(0, 6).join(", ")]
    .filter(Boolean)
    .join(" · ");
  return {
    title: job.title, // the root layout adds " · BenchBridge"
    description: summary,
    openGraph: { title: job.title, description: summary, type: "website", siteName: "BenchBridge" },
  };
}

export default async function PublicJobPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const [job, user] = await Promise.all([getPublicJob(id), getCurrentUser()]);
  // Shared by a recruiter: they get the candidate if nobody owns them yet.
  const ref = cleanRef(sp.ref);
  if (!job) notFound();

  const open = job.status === "open";
  const isStaff = user && user.role !== "candidate";

  return (
    <div className="flex-1 bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 text-sm font-bold text-white shadow-sm">
              B
            </span>
            <span className="text-lg font-semibold tracking-tight text-gray-900">BenchBridge</span>
          </Link>
          {user ? (
            <Link href="/dashboard" className={buttonClass("ghost")}>
              My dashboard
            </Link>
          ) : (
            <Link href={`/login?next=${encodeURIComponent(`/jobs/${job.id}`)}`} className={buttonClass("ghost")}>
              Sign in
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {sp.error === "closed" || !open ? (
          <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            This job is no longer accepting applications.{" "}
            {user?.role === "candidate" ? (
              <>
                <Link href="/candidate/jobs" className="font-medium underline">
                  See open jobs
                </Link>{" "}
                that match your profile.
              </>
            ) : !user ? (
              <>
                <Link href="/signup/candidate" className="font-medium underline">
                  Create a profile
                </Link>{" "}
                and we&apos;ll let you know about similar roles.
              </>
            ) : null}
          </p>
        ) : null}
        {sp.error === "staff" && (
          <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            You&apos;re signed in with a team or recruiter account. Only candidate accounts can apply.
          </p>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-[var(--shadow-card)] lg:col-span-2">
            <h1 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">{job.title}</h1>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-600">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-gray-400" aria-hidden />
                {job.location || "Location flexible"} · {WORK_MODE_LABEL[job.work_mode]}
              </span>
              {job.duration && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-gray-400" aria-hidden />
                  {job.duration}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <BriefcaseBusiness className="h-4 w-4 text-gray-400" aria-hidden />
                {job.employment_types.join(" / ") || "Contract"}
              </span>
            </div>
            <div className="mt-5">
              <Tags items={job.skills} />
            </div>
            <h2 className="mt-8 mb-2 font-semibold text-gray-900">Job description</h2>
            <p className="text-sm leading-6 whitespace-pre-wrap text-gray-800">{job.description || "No description provided."}</p>
          </article>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-[var(--shadow-card)]">
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-gray-500">Pay rate</dt>
                  <dd className="font-medium text-gray-900">
                    {job.candidate_pay_rate ? formatRate(job.candidate_pay_rate) : "Discussed with our team"}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Visa accepted</dt>
                  <dd>{job.visa_allowed.length ? job.visa_allowed.join(", ") : "Any"}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Minimum experience</dt>
                  <dd>{job.experience_min != null ? `${job.experience_min} years` : "Not specified"}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Posted</dt>
                  <dd>{new Date(job.created_at).toLocaleDateString()}</dd>
                </div>
              </dl>

              {open && !isStaff && (
                <>
                  {/* Plain <a>, not <Link>: the apply route has side effects and must not be prefetched. */}
                  <a href={`/jobs/${job.id}/apply${ref ? `?ref=${ref}` : ""}`} className={`${buttonClass("primary")} mt-6 w-full justify-center py-3 text-base`}>
                    Apply now <ArrowRight className="h-4 w-4" aria-hidden />
                  </a>
                  <p className="mt-3 text-xs text-gray-500">
                    {user
                      ? "We'll check your profile is complete, then send your application."
                      : "Sign in or create a free candidate account. Your application is sent once your profile is complete."}
                  </p>
                </>
              )}
              {open && isStaff && (
                <p className="mt-6 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
                  This is the public page candidates see. Only candidate accounts can apply.
                </p>
              )}
            </div>
            <p className="px-2 text-xs text-gray-500">
              Your contact details are never shared with outside recruiters without your approval.
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}
