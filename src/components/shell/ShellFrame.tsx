"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  ClipboardList,
  FileText,
  Inbox,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  PlusCircle,
  Search,
  Send,
  Settings,
  UserCircle2,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type { NavItem } from "@/lib/roles";

const ICONS: Record<string, LucideIcon> = {
  "/admin": LayoutDashboard,
  "/admin/unclaimed": UserPlus,
  "/admin/candidates": Users,
  "/admin/jobs": Briefcase,
  "/admin/submissions": Send,
  "/admin/users": UserCircle2,
  "/admin/vendors": Building2,
  "/admin/activity": Activity,
  "/admin/outbox": Mail,
  "/admin/settings": Settings,
  "/recruiter": LayoutDashboard,
  "/recruiter/unclaimed": UserPlus,
  "/recruiter/candidates": Users,
  "/recruiter/applications": Inbox,
  "/recruiter/jobs": Briefcase,
  "/recruiter/submissions": Send,
  "/recruiter/hotlist": FileText,
  "/recruiter/stats": BarChart3,
  "/recruiter/activity": Activity,
  "/vendor": Briefcase,
  "/vendor/jobs/new": PlusCircle,
  "/vendor/company": Building2,
  "/candidate": LayoutDashboard,
  "/candidate/profile": UserCircle2,
  "/candidate/jobs": Briefcase,
  "/candidate/applications": ClipboardList,
};

/** Root sections ("/admin") only match exactly; others also match their sub-pages. */
function isActive(pathname: string, href: string, all: NavItem[]) {
  if (pathname === href) return true;
  const isRoot = all.some((n) => n.href !== href && n.href.startsWith(href + "/"));
  if (isRoot) return false;
  return pathname.startsWith(href + "/");
}

export function ShellFrame({
  nav,
  user,
  unread,
  logout,
  children,
}: {
  nav: NavItem[];
  user: { name: string; email: string; roleLabel: string };
  unread: number;
  logout: () => Promise<void>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const initials =
    user.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || user.email[0]?.toUpperCase();

  const navList = (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
      {nav.map((item) => {
        const Icon = ICONS[item.href] ?? LayoutDashboard;
        const active = isActive(pathname, item.href, nav);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
              active ? "bg-white/10 text-white" : "text-blue-100/70 hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${active ? "text-white" : "text-blue-200/60 group-hover:text-white"}`} aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  const brand = (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-5 py-5" onClick={() => setOpen(false)}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 text-sm font-bold text-white shadow-sm">
        B
      </span>
      <span className="text-base font-semibold tracking-tight text-white">BenchBridge</span>
    </Link>
  );

  const sidebarFooter = (
    <div className="border-t border-white/10 p-3">
      <Link href="/account" className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5" onClick={() => setOpen(false)}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
          {initials}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-white">{user.name || user.email}</span>
          <span className="block truncate text-xs text-blue-200/60">{user.roleLabel}</span>
        </span>
      </Link>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-1">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-gray-900 lg:flex">
        {brand}
        {navList}
        {sidebarFooter}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button className="absolute inset-0 bg-gray-900/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85%] flex-col bg-gray-900">
            <button
              className="absolute top-4 right-3 rounded-lg p-1.5 text-blue-100/70 hover:bg-white/10 hover:text-white"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            {brand}
            {navList}
            {sidebarFooter}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-gray-200 bg-white/85 px-4 backdrop-blur sm:px-6">
          <button
            className="-ml-1 rounded-lg p-1.5 text-gray-600 hover:bg-gray-100 lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-semibold text-gray-900 lg:hidden">BenchBridge</span>

          <form action="/search" className="relative hidden max-w-md flex-1 md:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
            <input
              name="q"
              placeholder="Search candidates, jobs, submissions…"
              aria-label="Search"
              className="w-full rounded-lg border border-gray-200 bg-gray-50 py-1.5 pr-3 pl-9 text-sm placeholder:text-gray-400 focus:border-blue-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-100"
            />
          </form>

          <div className="ml-auto flex items-center gap-1">
            <Link
              href="/notifications"
              className="relative rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              title="Notifications"
            >
              <Bell className="h-5 w-5" aria-hidden />
              <span className="sr-only">Notifications</span>
              {unread > 0 && (
                <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white ring-2 ring-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <form action={logout}>
              <button
                type="submit"
                aria-label="Sign out"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              >
                <LogOut className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
