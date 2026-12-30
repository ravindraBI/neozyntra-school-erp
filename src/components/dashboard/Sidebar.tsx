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
    <div className="relative flex h-full flex-col overflow-hidden border-r border-[#E4E4E7] bg-white text-[#171717] shadow-[1px_0_2px_rgba(0,0,0,0.02)] transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:shadow-none">
      {/* Minimalist School Brand Header (Aligned with Topbar Height) */}
      <div className="flex h-14 shrink-0 items-center border-b border-[#E4E4E7] px-4 sm:h-16 dark:border-[#262626]">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="group flex min-w-0 flex-1 items-center gap-3 pr-7 lg:pr-0"
        >
          {showLogo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url!}
              alt={`${displaySchoolName} logo`}
              onError={() => setLogoFailed(true)}
              className="h-9 w-9 shrink-0 rounded-xl bg-white object-contain p-0.5 ring-1 ring-[#E4E4E7] dark:ring-[#262626]"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#171717] text-xs font-bold tracking-tight text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]">
              {getSchoolInitials(displaySchoolName)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-snug text-[#171717] dark:text-[#F5F5F5]">
              {displaySchoolName}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="inline-flex items-center rounded border border-[#E4E4E7] bg-[#F3F4F6] px-1.5 py-px font-mono text-[10px] font-medium uppercase tracking-wider tabular-nums text-[#666666] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#A1A1AA]">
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
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#737373] transition-colors duration-150 hover:text-[#171717] dark:text-[#71717A] dark:hover:text-[#F5F5F5]"
              >
                <span
                  className={
                    groupHasActive ? "text-[#171717] dark:text-[#F5F5F5]" : ""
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

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          prefetch={true}
                          onClick={onNavigate}
                          aria-current={active ? "page" : undefined}
                          className={`group relative flex items-center gap-2.5 rounded-lg py-2 pl-3 pr-2.5 text-[13px] transition-[background-color,color,transform] duration-150 active:scale-[0.985] ${
                            active
                              ? "bg-[#171717]/[0.06] font-semibold text-[#171717] dark:bg-white/[0.08] dark:text-white"
                              : "font-medium text-[#666666] hover:bg-[#F3F4F6] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:bg-white/[0.05] dark:hover:text-[#F5F5F5]"
                          }`}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1.5 left-0 top-1.5 w-[2.5px] rounded-full bg-[#171717] dark:bg-[#F5F5F5]"
                            />
                          )}
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-colors duration-150 ${
                              active
                                ? "text-[#171717] dark:text-white"
                                : "text-[#737373] group-hover:text-[#171717] dark:text-[#71717A] dark:group-hover:text-[#F5F5F5]"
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

      {/* Bordered Monochrome Plan & Session Card */}
      <div className="shrink-0 border-t border-[#E4E4E7] p-3 dark:border-[#262626]">
        <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3 text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373] dark:text-[#A1A1AA]">
                {planMeta.label}
                {subscription.normalizedStatus === "trial" ? " Trial" : ""}
              </p>
              <p className="font-mono text-xs font-semibold tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                {activeSession?.name ?? "No Session"}
              </p>
            </div>
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#666666] dark:border-[#262626] dark:bg-[#121212] dark:text-[#A1A1AA]">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#666666] dark:text-[#A1A1AA]">
            <span>Max Quota</span>
            <span className="font-mono font-semibold tabular-nums text-[#171717] dark:text-[#F5F5F5]">
              {school.max_students} students
            </span>
          </div>
          <Link
            href="/dashboard/about"
            onClick={onNavigate}
            className="mt-2.5 block rounded-lg border border-[#E4E4E7] bg-white py-1.5 text-center text-[11px] font-semibold text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[background-color,border-color,color,transform] duration-150 hover:border-[#D4D4D8] hover:bg-[#F3F4F6] active:scale-[0.985] dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:shadow-none dark:hover:border-[#3F3F46] dark:hover:bg-[#262626]"
          >
            License &amp; Support
          </Link>
        </div>
      </div>
    </div>
  );
}
