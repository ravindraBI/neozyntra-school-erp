"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarRange, Menu, X } from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { formatRoleLabel } from "@/types/auth";
import { DASHBOARD_NAV_GROUPS } from "./navigation";
import { useSchoolContext } from "./SchoolContextProvider";

function getSchoolInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return "NZ";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

interface SidebarContentProps {
  onNavigate?: () => void;
}

function SidebarContent({ onNavigate }: SidebarContentProps) {
  const pathname = usePathname();
  const { school } = useSchoolContext();
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [school.logo_url]);

  const showLogo = Boolean(school.logo_url) && !logoFailed;

  return (
    <div className="flex h-full flex-col bg-[#0F172A] text-slate-200">
      {/* Dynamic School Brand Header */}
      <div className="border-b border-slate-800 px-4 py-4">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-3"
        >
          {showLogo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url!}
              alt={`${school.name} logo`}
              onError={() => setLogoFailed(true)}
              className="h-10 w-10 shrink-0 rounded-xl bg-white object-cover ring-1 ring-slate-700"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-sm font-bold text-indigo-300 ring-1 ring-inset ring-indigo-400/30">
              {getSchoolInitials(school.name)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-snug text-white">
              {school.name}
            </p>
            <span className="mt-1 inline-flex items-center rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-indigo-300 ring-1 ring-inset ring-slate-700">
              {school.school_code}
            </span>
          </div>
        </Link>
      </div>

      {/* Grouped Navigation */}
      <nav
        aria-label="School ERP Navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {DASHBOARD_NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                        active
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? "text-white"
                              : "text-slate-400 group-hover:text-slate-200"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.phaseBadge && (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                            active
                              ? "bg-white/20 text-white"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {item.phaseBadge.replace("Phase ", "P")}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Sidebar Footer */}
      <div className="border-t border-slate-800 px-4 py-3">
        <p className="text-[11px] text-slate-400">
          Powered by{" "}
          <span className="font-semibold text-slate-200">
            NeoZyntra School ERP
          </span>
        </p>
      </div>
    </div>
  );
}

interface DashboardShellProps {
  children: ReactNode;
}

export function DashboardShell({ children }: DashboardShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { sessions, activeSessionId, setActiveSessionId, profile } =
    useSchoolContext();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden print:hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:shadow-lg">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[1px] print:hidden lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Sidebar Drawer */}
      <aside
        aria-label="Mobile Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transform shadow-2xl transition-transform duration-200 ease-out print:hidden lg:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
        <SidebarContent onNavigate={() => setDrawerOpen(false)} />
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col print:pl-0 lg:pl-64">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur print:hidden sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Academic Session Switcher */}
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:flex">
                <CalendarRange className="h-4 w-4 text-slate-400" />
                <span>Session:</span>
              </div>
              {sessions.length > 0 ? (
                <select
                  aria-label="Select Academic Session"
                  value={activeSessionId ?? ""}
                  onChange={(e) => setActiveSessionId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 sm:text-sm"
                >
                  {sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name}
                      {session.is_current ? " (Current)" : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                  No Session
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden items-center gap-2.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 sm:flex">
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0F172A] text-[10px] font-bold text-white">
                {(profile.full_name || profile.email || "U")
                  .slice(0, 1)
                  .toUpperCase()}
              </div>
              <div className="flex items-center gap-2">
                <span className="max-w-[140px] truncate text-xs font-semibold text-slate-800">
                  {profile.full_name || profile.email}
                </span>
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                  {formatRoleLabel(profile.role)}
                </span>
              </div>
            </div>

            <LogoutButton variant="light" />
          </div>
        </header>

        <main className="flex-1 px-4 py-6 print:p-0 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
