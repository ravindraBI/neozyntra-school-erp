"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, PanelLeftClose, Sparkles } from "lucide-react";
import { getPlanMeta } from "@/components/super-admin/helpers";
import { useTheme } from "@/components/theme/ThemeProvider";
import { canAccessDashboardPath } from "@/lib/auth/rbac";
import { toTitleCase } from "@/lib/format/text";
import { DASHBOARD_NAV_GROUPS, type NavIconTint } from "./navigation";
import { useSchoolContext } from "./SchoolContextProvider";

const STORAGE_KEY = "nz_sidebar_groups_v1";

const GROUP_DISPLAY_TITLE: Record<string, string> = {
  overview: "MENU",
  academics: "ACADEMICS",
  "daily-ops": "DAILY OPS",
  "finance-exams": "FINANCE & EXAMS",
  "admin-docs": "ADMIN & DOCS",
};

const NAV_TINT_LIGHT: Record<NavIconTint, string> = {
  emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
  indigo: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400",
  blue: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400",
  amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
  rose: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400",
  violet: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400",
  teal: "bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400",
  sky: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400",
};

const NAV_TINT_DARK_RAIL: Record<NavIconTint, string> = {
  emerald: "bg-emerald-500/15 text-emerald-400",
  indigo: "bg-indigo-500/15 text-indigo-400",
  blue: "bg-blue-500/15 text-blue-400",
  amber: "bg-amber-500/15 text-amber-400",
  rose: "bg-rose-500/15 text-rose-400",
  violet: "bg-violet-500/15 text-violet-400",
  teal: "bg-teal-500/15 text-teal-400",
  sky: "bg-sky-500/15 text-sky-400",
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
  showDesktopCollapse?: boolean;
}

export function Sidebar({
  onNavigate,
  showDesktopCollapse = false,
}: SidebarProps) {
  const pathname = usePathname();
  const { school, activeSession, subscription, profile } = useSchoolContext();
  const { prefs, resolvedTheme, toggleSidebarCollapsed } = useTheme();
  const [logoFailed, setLogoFailed] = useState(false);

  const isAlwaysDarkRail = prefs.sidebarTheme === "dark";
  const isDarkSurface = isAlwaysDarkRail || resolvedTheme === "dark";
  const isDarkMonoAccent = isAlwaysDarkRail && prefs.accent === "slate";
  const railAccentBg = isDarkMonoAccent ? "#F5F5F5" : "var(--accent)";
  const railAccentFg = isDarkMonoAccent ? "#0A0A0A" : "var(--accent-fg)";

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

  const shellClasses = isAlwaysDarkRail
    ? "border-r border-[#1E293B] bg-[#0F172A] text-slate-100 shadow-[1px_0_4px_rgba(15,23,42,0.12)] dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:shadow-none"
    : "border-r border-[var(--border)] bg-white text-[#0F172A] shadow-[1px_0_4px_rgba(15,23,42,0.03)] dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:shadow-none";

  const headerBorderClass = isAlwaysDarkRail
    ? "border-[#1E293B] dark:border-[#262626]"
    : "border-[var(--border)] dark:border-[#262626]";

  return (
    <div
      className={`relative flex h-full w-full flex-col overflow-hidden transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${shellClasses}`}
    >
      {/* School Brand Header (Aligned with Topbar Height) */}
      <div
        className={`flex h-14 shrink-0 items-center gap-2 border-b px-3.5 sm:h-16 ${headerBorderClass}`}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="group flex min-w-0 flex-1 items-center gap-2.5 pr-6 lg:pr-0"
        >
          {showLogo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url!}
              alt={`${displaySchoolName} logo`}
              onError={() => setLogoFailed(true)}
              className={`h-9 w-9 shrink-0 rounded-xl bg-white object-contain p-0.5 ring-1 ${
                isAlwaysDarkRail
                  ? "ring-white/15 dark:ring-[#262626]"
                  : "ring-[var(--border)] dark:ring-[#262626]"
              }`}
            />
          ) : (
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold tracking-tight shadow-xs"
              style={{
                backgroundColor: railAccentBg,
                color: railAccentFg,
              }}
            >
              {getSchoolInitials(displaySchoolName)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p
              className={`truncate text-sm font-semibold leading-snug ${
                isAlwaysDarkRail
                  ? "text-white dark:text-[#F5F5F5]"
                  : "text-[#0F172A] dark:text-[#F5F5F5]"
              }`}
            >
              {displaySchoolName}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded border px-1.5 py-px font-mono text-[10px] font-medium uppercase tracking-wider tabular-nums ${
                  isAlwaysDarkRail
                    ? "border-slate-700 bg-slate-800/80 text-slate-300 dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#A1A1AA]"
                    : "border-[var(--border)] bg-[#F1F5F9] text-[#475569] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#A1A1AA]"
                }`}
              >
                {school.school_code}
              </span>
            </div>
          </div>
        </Link>

        {showDesktopCollapse && (
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title="Hide sidebar for full-width view"
            aria-label="Collapse sidebar"
            className={`hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 lg:inline-flex ${
              isAlwaysDarkRail
                ? "border-slate-700/80 bg-slate-800/60 text-slate-300 hover:bg-slate-700 hover:text-white dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#A1A1AA] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
                : "border-[var(--border)] bg-[var(--surface-muted)] text-[#475569] hover:border-[var(--border-hover)] hover:bg-[#EEF2F7] hover:text-[#0F172A] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#A1A1AA] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
            }`}
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Collapsible Grouped Navigation */}
      <nav
        aria-label="School ERP Navigation"
        className="sidebar-scroll relative flex-1 space-y-3 overflow-y-auto px-3 py-3.5"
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
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors duration-150 ${
                  isAlwaysDarkRail
                    ? "text-slate-400 hover:text-slate-200 dark:text-[#71717A] dark:hover:text-[#F5F5F5]"
                    : "text-[#64748B] hover:text-[#0F172A] dark:text-[#71717A] dark:hover:text-[#F5F5F5]"
                }`}
              >
                <span
                  className={
                    groupHasActive
                      ? isAlwaysDarkRail
                        ? "text-white dark:text-[#F5F5F5]"
                        : "text-[#0F172A] dark:text-[#F5F5F5]"
                      : ""
                  }
                >
                  {GROUP_DISPLAY_TITLE[group.id] ?? group.title}
                </span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isOpen ? "rotate-0" : "-rotate-90"
                  }`}
                />
              </button>

              {isOpen && (
                <ul className="space-y-0.5 pb-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isNavItemActive(pathname, item.href);
                    const iconWellTone = isDarkSurface
                      ? NAV_TINT_DARK_RAIL[item.tint]
                      : NAV_TINT_LIGHT[item.tint];

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          prefetch={true}
                          onClick={onNavigate}
                          aria-current={active ? "page" : undefined}
                          style={
                            active
                              ? {
                                  backgroundColor: isAlwaysDarkRail
                                    ? isDarkMonoAccent
                                      ? "rgba(255, 255, 255, 0.14)"
                                      : "color-mix(in srgb, var(--accent) 22%, transparent)"
                                    : "var(--accent-soft)",
                                }
                              : undefined
                          }
                          className={`group relative flex items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-2.5 text-[13px] transition-[background-color,color,transform] duration-150 active:scale-[0.985] ${
                            active
                              ? `nz-nav-link-active font-semibold ${
                                  isAlwaysDarkRail
                                    ? "text-white"
                                    : "text-[var(--accent-text)]"
                                }`
                              : isAlwaysDarkRail
                                ? "font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white dark:text-[#A1A1AA] dark:hover:bg-white/[0.05] dark:hover:text-[#F5F5F5]"
                                : "font-medium text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:bg-white/[0.05] dark:hover:text-[#F5F5F5]"
                          }`}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-full"
                              style={{ backgroundColor: railAccentBg }}
                            />
                          )}
                          <span
                            className={`nz-nav-icon flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors duration-150 ${
                              active
                                ? "shadow-xs"
                                : iconWellTone
                            }`}
                            style={
                              active
                                ? {
                                    backgroundColor: railAccentBg,
                                    color: railAccentFg,
                                  }
                                : undefined
                            }
                          >
                            <Icon className="h-3.5 w-3.5 stroke-[2]" />
                          </span>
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

      {/* License Quota & Session Footer Card */}
      <div
        className={`shrink-0 border-t p-3 ${headerBorderClass}`}
      >
        <div
          className={`rounded-xl border p-3 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isAlwaysDarkRail
              ? "border-slate-700/80 bg-slate-800/60 text-slate-100 dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5]"
              : "border-[var(--border)] bg-[var(--surface-muted)] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p
                className={`text-[10px] font-semibold uppercase tracking-wider ${
                  isAlwaysDarkRail
                    ? "text-slate-400 dark:text-[#A1A1AA]"
                    : "text-[#64748B] dark:text-[#A1A1AA]"
                }`}
              >
                {planMeta.label}
                {subscription.normalizedStatus === "trial" ? " Trial" : ""}
              </p>
              <p className="font-mono text-xs font-semibold tabular-nums">
                {activeSession?.name ?? "No Session"}
              </p>
            </div>
            <span
              className="nz-icon-well inline-flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-200/70 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400"
            >
              <Sparkles className="h-3.5 w-3.5" />
            </span>
          </div>
          <div
            className={`mt-2 flex items-center justify-between text-[11px] ${
              isAlwaysDarkRail
                ? "text-slate-400 dark:text-[#A1A1AA]"
                : "text-[#64748B] dark:text-[#A1A1AA]"
            }`}
          >
            <span>Student Quota</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                isAlwaysDarkRail
                  ? "text-slate-100 dark:text-[#F5F5F5]"
                  : "text-[#0F172A] dark:text-[#F5F5F5]"
              }`}
            >
              {school.max_students.toLocaleString("en-IN")} max
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            <Link
              href="/dashboard/about"
              onClick={onNavigate}
              className={`block flex-1 rounded-lg border py-1.5 text-center text-[11px] font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] ${
                isAlwaysDarkRail
                  ? "border-slate-700 bg-slate-900/70 text-slate-100 hover:bg-slate-700/80 dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:hover:bg-[#262626]"
                  : "border-[var(--border)] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[var(--border-hover)] hover:bg-[#F1F5F9] dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:shadow-none dark:hover:border-[#3F3F46] dark:hover:bg-[#262626]"
              }`}
            >
              License &amp; Support
            </Link>
            {showDesktopCollapse && (
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title="Hide Sidebar"
                aria-label="Hide sidebar"
                className={`hidden h-[29px] w-[29px] shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 lg:inline-flex ${
                  isAlwaysDarkRail
                    ? "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-700 hover:text-white dark:border-[#262626] dark:bg-[#121212] dark:text-[#A1A1AA] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
                    : "border-[var(--border)] bg-white text-[#475569] hover:border-[var(--border-hover)] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:border-[#262626] dark:bg-[#121212] dark:text-[#A1A1AA] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
                }`}
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
