import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  FileSearch,
  Lock,
  Send,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { buttonClass } from "@/lib/styles";

const ROLES = [
  {
    icon: UserRound,
    title: "Candidates",
    text: "Upload your resume once. AI fills your profile, you see matching roles, and you apply in one click. Our bench sales team does the marketing.",
    cta: { href: "/signup/candidate", label: "Create a profile" },
  },
  {
    icon: Building2,
    title: "Recruiters",
    text: "Post requirements with rates, visa and location needs. See how many candidates were submitted, interviewed and selected.",
    cta: { href: "/signup/recruiter", label: "Post requirements" },
  },
  {
    icon: Users,
    title: "Bench sales team",
    text: "Claim candidates, avoid duplicate submissions, collect right-to-represent, and send to recruiters from your own Gmail.",
    cta: { href: "/login", label: "Team sign in" },
  },
];

const STEPS = [
  { icon: FileSearch, title: "A recruiter posts a requirement", text: "Skills, rate, visa, location. The client name stays hidden from candidates." },
  { icon: Sparkles, title: "Candidates apply or get matched", text: "Every profile gets a match score, so our team finds the right people fast." },
  { icon: BadgeCheck, title: "Candidate approves representation", text: "One click to approve the RTR, with the time recorded." },
  { icon: Send, title: "Our team submits and tracks", text: "Submitted → interview → selected. Everyone sees the status they need." },
];

export default async function HomePage() {
  await connection(); // always render per request (depends on env + session)
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-2xl font-bold">BenchBridge setup needed</h1>
        <p className="mt-2 text-gray-700">
          Copy <code>.env.example</code> to <code>.env.local</code>, fill in your Supabase keys, and restart the dev server.
          See <code>README.md</code>.
        </p>
      </main>
    );
  }

  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <div className="flex-1 bg-white">
      {/* Nav */}
      <header className="sticky top-0 z-20 border-b border-gray-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 text-sm font-bold text-white shadow-sm">
              B
            </span>
            <span className="text-lg font-semibold tracking-tight text-gray-900">BenchBridge</span>
          </Link>
          <nav className="flex items-center gap-2">
            <Link href="/login" className={buttonClass("ghost")}>
              Sign in
            </Link>
            <Link href="/signup" className={buttonClass("primary")}>
              Get started
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-40 -z-0 flex justify-center">
          <div className="h-[28rem] w-[56rem] rounded-full bg-gradient-to-r from-blue-200/50 via-blue-100/40 to-sky-100/50 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-4xl px-4 pt-20 pb-16 text-center sm:px-6 sm:pt-28">
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
            <Lock className="h-3.5 w-3.5" aria-hidden /> Privacy-first bench sales
          </span>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-gray-900 sm:text-6xl">
            Get the right consultant to the right role, <span className="text-blue-600">faster.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-gray-600">
            BenchBridge connects candidates, recruiters and our bench sales team in one portal: AI resume parsing,
            match scores, right-to-represent and a clear pipeline from submission to placement.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/signup/candidate" className={`${buttonClass("primary")} px-6 py-3 text-base`}>
              I&apos;m looking for a role <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/signup/recruiter" className={`${buttonClass("secondary")} px-6 py-3 text-base`}>
              I have requirements
            </Link>
          </div>
        </div>
      </section>

      {/* Roles */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="grid gap-6 md:grid-cols-3">
          {ROLES.map(({ icon: Icon, title, text, cta }) => (
            <div key={title} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-6 shadow-[var(--shadow-card)]">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <h3 className="mt-4 text-lg font-semibold text-gray-900">{title}</h3>
              <p className="mt-2 flex-1 text-sm leading-6 text-gray-600">{text}</p>
              <Link href={cta.href} className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700">
                {cta.label} <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-gray-100 bg-gray-50">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight text-gray-900">How it works</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-gray-600">From requirement to placement, without spreadsheets or lost emails.</p>
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="rounded-2xl border border-gray-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                    {i + 1}
                  </span>
                  <Icon className="h-5 w-5 text-blue-600" aria-hidden />
                </div>
                <h3 className="mt-4 font-semibold text-gray-900">{title}</h3>
                <p className="mt-1 text-sm leading-6 text-gray-600">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-gray-900 px-8 py-14 text-center text-white sm:px-16">
          <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-blue-500/30 blur-3xl" />
          <h2 className="relative text-3xl font-semibold tracking-tight">Ready to get started?</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-blue-100/80">
            Create a free account in under a minute. Candidates’ contact details are never shared with outside recruiters.
          </p>
          <div className="relative mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={`${buttonClass("primary")} bg-white px-6 py-3 text-base text-gray-900 hover:bg-blue-50`}>
              Create an account
            </Link>
            <Link href="/login" className="inline-flex items-center rounded-lg px-6 py-3 text-base font-medium text-white ring-1 ring-white/30 hover:bg-white/10">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-gray-500 sm:px-6">
          <span>© {new Date().getFullYear()} BenchBridge</span>
          <span>Internal bench sales portal</span>
        </div>
      </footer>
    </div>
  );
}
