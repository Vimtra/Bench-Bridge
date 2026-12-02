import Link from "next/link";
import { CheckCircle2 } from "lucide-react";

const POINTS = [
  "Your contact details are never shared with outside recruiters",
  "Our bench sales team markets your profile",
  "Track every submission and interview in one place",
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen flex-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-gray-900 p-12 text-white lg:flex lg:flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-blue-600/30 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -bottom-32 h-96 w-96 rounded-full bg-blue-400/20 blur-3xl"
        />
        <Link href="/" className="relative flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 font-bold shadow-sm">
            B
          </span>
          <span className="text-lg font-semibold tracking-tight">BenchBridge</span>
        </Link>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight">
            The bridge between great consultants and the roles that need them.
          </h2>
          <ul className="mt-8 space-y-3 text-sm text-blue-100/80">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-blue-100/50">© {new Date().getFullYear()} BenchBridge</p>
      </aside>

      {/* Form */}
      <div className="flex flex-col items-center justify-center bg-white px-4 py-12 sm:px-8">
        <Link href="/" className="mb-8 flex items-center gap-2 lg:hidden">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 text-sm font-bold text-white">
            B
          </span>
          <span className="text-lg font-semibold tracking-tight text-gray-900">BenchBridge</span>
        </Link>
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
