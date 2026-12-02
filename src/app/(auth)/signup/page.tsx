import Link from "next/link";
import { ArrowRight, Building2, UserRound } from "lucide-react";

const OPTIONS = [
  {
    href: "/signup/candidate",
    icon: UserRound,
    title: "I'm a candidate",
    text: "Find contract roles. Our bench sales team markets your profile to hiring recruiters.",
  },
  {
    href: "/signup/recruiter",
    icon: Building2,
    title: "I'm a recruiter",
    text: "Post requirements and track how they're being filled.",
  },
];

export default function SignupChooserPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-gray-900">Create an account</h1>
      <p className="mt-1 mb-8 text-sm text-gray-500">Choose the account type that fits you.</p>
      <div className="space-y-3">
        {OPTIONS.map(({ href, icon: Icon, title, text }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-center gap-4 rounded-xl border border-gray-200 p-4 transition hover:border-blue-300 hover:bg-blue-50/50 hover:shadow-sm"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-gray-900">{title}</span>
              <span className="block text-sm text-gray-500">{text}</span>
            </span>
            <ArrowRight className="h-4 w-4 text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600" aria-hidden />
          </Link>
        ))}
      </div>
      <p className="mt-8 text-sm text-gray-600">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-blue-600 hover:text-blue-700">
          Sign in
        </Link>
      </p>
      <p className="mt-2 text-xs text-gray-400">Bench sales team accounts are created by the admin.</p>
    </>
  );
}
