"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from "lucide-react";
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
  emerald:
    "border border-emerald-200/80 bg-emerald-100 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300",
  indigo:
    "border border-indigo-200/80 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300",
  blue:
    "border border-blue-200/80 bg-blue-100 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/20 dark:text-blue-300",
  amber:
    "border border-amber-200/80 bg-amber-100 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300",
  rose:
    "border border-rose-200/80 bg-rose-100 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300",
  violet:
    "border border-violet-200/80 bg-violet-100 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/20 dark:text-violet-300",
  teal:
    "border border-teal-200/80 bg-teal-100 text-teal-700 dark:border-teal-500/30 dark:bg-teal-500/20 dark:text-teal-300",
  sky:
    "border border-sky-200/80 bg-sky-100 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/20 dark:text-sky-300",
};

const NAV_TINT_DARK_RAIL: Record<NavIconTint, string> = {
  emerald: "border border-emerald-500/30 bg-emerald-500/20 text-emerald-300",
  indigo: "border border-indigo-500/30 bg-indigo-500/20 text-indigo-300",
  blue: "border border-blue-500/30 bg-blue-500/20 text-blue-300",
  amber: "border border-amber-500/30 bg-amber-500/20 text-amber-300",
  rose: "border border-rose-500/30 bg-rose-500/20 text-rose-300",
  violet: "border border-violet-500/30 bg-violet-500/20 text-violet-300",
  teal: "border border-teal-500/30 bg-teal-500/20 text-teal-300",
  sky: "border border-sky-500/30 bg-sky-500/20 text-sky-300",
};

function getSchoolInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return "EZ";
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
  collapsed?: boolean;
}

interface FloatingTooltip {
  label: string;
  top: number;
  left: number;
}

export function Sidebar({
  onNavigate,
  showDesktopCollapse = false,
  collapsed = false,
}: SidebarProps) {
  const pathname = usePathname();
  const { school, activeSession, subscription, profile } = useSchoolContext();
  const { prefs, resolvedTheme, toggleSidebarCollapsed } = useTheme();
  const [logoFailed, setLogoFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [tooltip, setTooltip] = useState<FloatingTooltip | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!collapsed) setTooltip(null);
  }, [collapsed]);

  function showTooltipFor(e: React.MouseEvent<HTMLElement>, label: string) {
    if (!collapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  }

  function hideTooltip() {
    setTooltip(null);
  }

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
      {/* School Brand Header (Single Sidebar Collapse/Expand Toggle Lives Here) */}
      <div
        className={`flex shrink-0 border-b ${headerBorderClass} ${
          collapsed
            ? "flex-col items-center justify-center gap-2 px-2 py-3"
            : "h-14 items-center gap-2 px-3.5 sm:h-16"
        }`}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          onMouseEnter={(e) => showTooltipFor(e, displaySchoolName)}
          onMouseLeave={hideTooltip}
          aria-label={displaySchoolName}
          className={`group flex min-w-0 items-center ${
            collapsed ? "justify-center" : "flex-1 gap-2.5 pr-6 lg:pr-0"
          }`}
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
          {!collapsed && (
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
          )}
        </Link>

        {showDesktopCollapse && (
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              toggleSidebarCollapsed();
            }}
            onMouseEnter={(e) =>
              showTooltipFor(e, collapsed ? "Expand sidebar" : "Collapse sidebar")
            }
            onMouseLeave={hideTooltip}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className={`hidden shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 lg:inline-flex ${
              collapsed ? "h-8 w-9" : "h-7 w-7"
            } ${
              isAlwaysDarkRail
                ? "border-slate-700/80 bg-slate-800/70 text-slate-200 hover:bg-slate-700 hover:text-white dark:border-[#2C2C30] dark:bg-[#1A1A1A] dark:text-[#D4D4D8] dark:hover:bg-zinc-800 dark:hover:text-white"
                : "border-[var(--border)] bg-[var(--surface-muted)] text-[#334155] hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-[#2C2C30] dark:bg-[#1A1A1A] dark:text-[#D4D4D8] dark:hover:bg-zinc-800 dark:hover:text-white"
            }`}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Collapsible Grouped Navigation */}
      <nav
        aria-label="School ERP Navigation"
        onScroll={hideTooltip}
        className={`sidebar-scroll relative flex-1 overflow-y-auto overflow-x-hidden ${
          collapsed ? "space-y-2 px-2 py-3" : "space-y-3 px-3 py-3.5"
        }`}
      >
        {visibleGroups.map((group, groupIdx) => {
          const isOpen = collapsed ? true : (openGroups[group.id] ?? true);
          const groupHasActive = group.items.some((item) =>
            isNavItemActive(pathname, item.href)
          );

          return (
            <div key={group.id} className={collapsed ? "space-y-1" : "space-y-0.5"}>
              {collapsed ? (
                groupIdx > 0 && (
                  <div
                    aria-hidden="true"
                    className={`mx-2 my-1.5 h-px ${
                      isAlwaysDarkRail
                        ? "bg-slate-700/70 dark:bg-[#262626]"
                        : "bg-[var(--border)] dark:bg-[#262626]"
                    }`}
                  />
                )
              ) : (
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
              )}

              {isOpen && (
                <ul className={collapsed ? "space-y-1" : "space-y-0.5 pb-1"}>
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
                          onMouseEnter={(e) => showTooltipFor(e, item.label)}
                          onMouseLeave={hideTooltip}
                          onFocus={(e) => {
                            if (!collapsed) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            setTooltip({
                              label: item.label,
                              top: rect.top + rect.height / 2,
                              left: rect.right + 10,
                            });
                          }}
                          onBlur={hideTooltip}
                          aria-label={item.label}
                          aria-current={active ? "page" : undefined}
                          title={collapsed ? item.label : undefined}
                          style={
                            active
                              ? {
                                  backgroundColor: isAlwaysDarkRail
                                    ? isDarkMonoAccent
                                      ? "rgba(255, 255, 255, 0.14)"
                                      : "color-mix(in srgb, var(--accent) 24%, transparent)"
                                    : "var(--accent-soft)",
                                }
                              : undefined
                          }
                          className={`group relative flex items-center transition-[background-color,color,transform] duration-150 active:scale-[0.98] ${
                            collapsed
                              ? "mx-auto h-10 w-10 justify-center rounded-xl"
                              : "gap-2.5 rounded-lg py-1.5 pl-2.5 pr-2.5 text-[13px]"
                          } ${
                            active
                              ? `nz-nav-link-active font-semibold ${
                                  isAlwaysDarkRail
                                    ? "text-white"
                                    : "text-[var(--accent-text)]"
                                }`
                              : isAlwaysDarkRail
                                ? "font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white dark:text-[#A1A1AA] dark:hover:bg-zinc-800 dark:hover:text-white"
                                : "font-medium text-[#334155] hover:bg-slate-100 hover:text-slate-900 dark:text-[#A1A1AA] dark:hover:bg-zinc-800 dark:hover:text-white"
                          }`}
                        >
                          {active && !collapsed && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-full"
                              style={{ backgroundColor: railAccentBg }}
                            />
                          )}
                          <span
                            className={`nz-nav-icon flex shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ${
                              collapsed ? "h-8 w-8" : "h-6 w-6 rounded-md"
                            } ${active ? "shadow-xs" : iconWellTone}`}
                            style={
                              active
                                ? {
                                    backgroundColor: railAccentBg,
                                    color: railAccentFg,
                                  }
                                : undefined
                            }
                          >
                            <Icon
                              className={
                                collapsed
                                  ? "h-4 w-4 stroke-[2.1]"
                                  : "h-3.5 w-3.5 stroke-[2.1]"
                              }
                            />
                          </span>
                          {!collapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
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
        className={`shrink-0 border-t ${headerBorderClass} ${
          collapsed ? "flex justify-center p-2.5" : "p-3"
        }`}
      >
        {collapsed ? (
          <Link
            href="/dashboard/about"
            onClick={onNavigate}
            onMouseEnter={(e) => showTooltipFor(e, "License & Support")}
            onMouseLeave={hideTooltip}
            aria-label="License & Support"
            title="License & Support"
            className="nz-icon-well inline-flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-100 text-indigo-700 transition-colors duration-150 hover:bg-indigo-200 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300 dark:hover:bg-indigo-500/30"
          >
            <Sparkles className="h-4 w-4" />
          </Link>
        ) : (
          <div
            className={`rounded-xl border p-3 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isAlwaysDarkRail
                ? "border-slate-700/80 bg-slate-800/60 text-slate-100 dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5]"
                : "border-[var(--border)] bg-[var(--surface-muted)] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p
                  className={`truncate text-[10px] font-semibold uppercase tracking-wider ${
                    isAlwaysDarkRail
                      ? "text-slate-400 dark:text-[#A1A1AA]"
                      : "text-[#64748B] dark:text-[#A1A1AA]"
                  }`}
                >
                  {planMeta.label}
                  {subscription.normalizedStatus === "trial" ? " Trial" : ""}
                </p>
                <p className="truncate font-mono text-xs font-semibold tabular-nums">
                  {activeSession?.name ?? "No Session"}
                </p>
              </div>
              <span className="nz-icon-well inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-200/80 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300">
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
            <div className="mt-2.5">
              <Link
                href="/dashboard/about"
                onClick={onNavigate}
                className={`block w-full rounded-lg border py-1.5 text-center text-[11px] font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] ${
                  isAlwaysDarkRail
                    ? "border-slate-700 bg-slate-900/70 text-slate-100 hover:bg-slate-700 hover:text-white dark:border-[#2C2C30] dark:bg-[#121212] dark:text-[#F5F5F5] dark:hover:bg-zinc-800 dark:hover:text-white"
                    : "border-[var(--border)] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-[#2C2C30] dark:bg-[#121212] dark:text-[#F5F5F5] dark:shadow-none dark:hover:border-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-white"
                }`}
              >
                License &amp; Support
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Crisp Floating Hover Tooltip for Collapsed Mini Rail (never clipped by overflow) */}
      {mounted &&
        collapsed &&
        tooltip &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: tooltip.top, left: tooltip.left }}
            className="pointer-events-none fixed z-[90] -translate-y-1/2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            {tooltip.label}
          </div>,
          document.body
        )}
    </div>
  );
}
