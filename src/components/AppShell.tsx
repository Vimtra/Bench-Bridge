import type { ReactNode } from "react";
import type { CurrentUser } from "@/lib/auth";
import { ROLE_NAV, SELF_ROLE_LABEL } from "@/lib/roles";
import { logout } from "@/app/auth/actions";
import { createClient } from "@/lib/supabase/server";
import { fireDueReminders } from "@/lib/reminders";
import { ShellFrame } from "@/components/shell/ShellFrame";

export async function AppShell({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  await fireDueReminders(user.id, user.role);
  const supabase = await createClient();
  const { count: unread } = await supabase
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .is("read_at", null);

  return (
    <ShellFrame
      nav={ROLE_NAV[user.role]}
      user={{ name: user.fullName, email: user.email, roleLabel: SELF_ROLE_LABEL[user.role] }}
      unread={unread ?? 0}
      logout={logout}
    >
      {children}
    </ShellFrame>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  /** optional button/link shown on the right */
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-gray-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="h-full rounded-xl border border-gray-200 bg-white p-4 shadow-[var(--shadow-card)] transition hover:border-gray-300">
      <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-gray-900 tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

/** Consistent white panel. */
export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-gray-200 bg-white p-5 shadow-[var(--shadow-card)] ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="font-semibold text-gray-900">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
      <p className="font-medium text-gray-900">{title}</p>
      {children && <div className="mt-1 text-sm text-gray-500">{children}</div>}
    </div>
  );
}

export function ComingSoon({ items }: { items: string[] }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-white p-6">
      <p className="mb-2 text-sm font-medium text-gray-700">Coming soon:</p>
      <ul className="list-inside list-disc space-y-1 text-sm text-gray-600">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}
