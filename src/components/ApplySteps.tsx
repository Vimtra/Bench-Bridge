import { Check } from "lucide-react";

const STEPS = ["Create account", "Complete profile", "Application sent"] as const;

/**
 * Progress for the "apply from a shared job link" pipeline.
 * `current` is the step the visitor is on (1–3); 3 with `done` shows everything finished.
 */
export function ApplySteps({ current, done = false, signIn = false }: { current: 1 | 2 | 3; done?: boolean; signIn?: boolean }) {
  return (
    <ol className="mb-6 flex items-center gap-2 text-xs sm:text-sm" aria-label="Application progress">
      {STEPS.map((label, i) => {
        const step = i + 1;
        const complete = step < current || (done && step === current);
        const active = step === current && !done;
        return (
          <li key={label} className="flex flex-1 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                complete ? "bg-green-600 text-white" : active ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-600"
              }`}
            >
              {complete ? <Check className="h-3.5 w-3.5" aria-hidden /> : step}
            </span>
            <span className={active ? "font-medium text-gray-900" : "text-gray-500"}>
              {step === 1 && signIn ? "Sign in" : label}
            </span>
            {step < STEPS.length && <span className="hidden h-px flex-1 bg-gray-200 sm:block" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
