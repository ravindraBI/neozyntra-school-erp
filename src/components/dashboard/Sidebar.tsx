"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Sparkles } from "lucide-react";
import { getPlanMeta } from "@/components/super-admin/helpers";
import { canAccessDashboardPath } from "@/lib/auth/rbac";
import { toTitleCase } from "@/lib/format/text";
import { DASHBOARD_NAV_GROUPS } from "./navigation";
import { useSchoolContext } from "./SchoolContextProvider";

const STORAGE_KEY = "nz_sidebar_groups_v1";

const GROUP_DISPLAY_TITLE: Record<string, string> = {
  overview: "MENU",
  academics: "ACADEMICS",
  "daily-ops": "DAILY OPS",
  "finance-exams": "FINANCE & EXAMS",
  "admin-docs": "ADMIN & DOCS",
};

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

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const { school, activeSession, subscription, profile } = useSchoolContext();
  const [logoFailed, setLogoFailed] = useState(false);

  const visibleGroups = DASHBOARD_NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) =>
      canAccessDashboardPath(profile.role, item.href)
    ),
  })).filter((g) => g.items.length > 0);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {};
    for (const g of DASHBOARD_NAV_GROUPS) {
      defaults[g.id] = g.defaultOpen;
    }
    return defaults;
  });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, boolean>;
        setOpenGroups((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const activeGroup = DASHBOARD_NAV_GROUPS.find((g) =>
      g.items.some((item) => isNavItemActive(pathname, item.href))
    );
    if (!activeGroup) return;
    setOpenGroups((prev) => {
      if (prev[activeGroup.id]) return prev;
      return { ...prev, [activeGroup.id]: true };
    });
  }, [pathname]);

  useEffect(() => {
    setLogoFailed(false);
  }, [school.logo_url]);

  function toggleGroup(groupId: string) {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  const showLogo = Boolean(school.logo_url) && !logoFailed;
  const displaySchoolName = toTitleCase(school.name) || school.name;
  const planMeta = getPlanMeta(school.plan_type);

  return (
    <div className="relative flex h-full flex-col overflow-hidden border-r border-slate-200/70 bg-white text-slate-700 dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-200">
      {/* Minimalist School Brand Header */}
      <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="group flex items-center gap-3"
        >
          {showLogo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url!}
              alt={`${displaySchoolName} logo`}
              onError={() => setLogoFailed(true)}
              className="h-10 w-10 shrink-0 rounded-2xl bg-white object-contain p-0.5 shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-700"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3B5BFD] to-[#4F46E5] text-sm font-bold text-white shadow-md shadow-indigo-500/25">
              {getSchoolInitials(displaySchoolName)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold leading-snug text-slate-900 dark:text-white">
              {displaySchoolName}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="inline-flex items-center rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                {school.school_code}
              </span>
            </div>
          </div>
        </Link>
      </div>

      {/* Collapsible Grouped Navigation */}
      <nav
        aria-label="School ERP Navigation"
        className="sidebar-scroll relative flex-1 space-y-3 overflow-y-auto px-3 py-4"
      >
        {visibleGroups.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          const groupHasActive = group.items.some((item) =>
            isNavItemActive(pathname, item.href)
          );

          return (
            <div key={group.id} className="space-y-0.5">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 transition hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
              >
                <span className={groupHasActive ? "text-indigo-600 dark:text-indigo-400" : ""}>
                  {GROUP_DISPLAY_TITLE[group.id] ?? group.title}
                </span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform duration-200 ${
                    isOpen ? "rotate-0" : "-rotate-90"
                  }`}
                />
              </button>

              {isOpen && (
                <ul className="space-y-0.5 pb-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isNavItemActive(pathname, item.href);

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          prefetch={true}
                          onClick={onNavigate}
                          className={`group flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all duration-150 ${
                            active
                              ? "bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] text-white shadow-md shadow-indigo-500/25"
                              : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-colors ${
                              active
                                ? "text-white"
                                : "text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-300"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Compact Dark Navy Plan & Session Card */}
      <div className="p-3">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F172A] to-[#1E1B4B] p-3.5 text-white shadow-lg">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-indigo-500/30 blur-2xl"
          />
          <div className="relative flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                {planMeta.label}
                {subscription.normalizedStatus === "trial" ? " Trial" : ""}
              </p>
              <p className="font-mono text-xs font-bold tabular-nums text-white">
                {activeSession?.name ?? "No Session"}
              </p>
            </div>
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-white/10 text-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="relative mt-2.5 flex items-center justify-between text-[10px] text-slate-300">
            <span>Max Quota</span>
            <span className="font-mono font-bold tabular-nums text-white">
              {school.max_students} students
            </span>
          </div>
          <Link
            href="/dashboard/about"
            onClick={onNavigate}
            className="relative mt-2.5 block rounded-xl bg-white/10 py-1.5 text-center text-[11px] font-semibold text-white transition hover:bg-white/20"
          >
            License &amp; Support
          </Link>
        </div>
      </div>
    </div>
  );
}
