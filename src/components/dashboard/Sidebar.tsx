"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Sparkles } from "lucide-react";
import { toTitleCase } from "@/lib/format/text";
import { DASHBOARD_NAV_GROUPS } from "./navigation";
import { useSchoolContext } from "./SchoolContextProvider";

const STORAGE_KEY = "nz_sidebar_groups_v1";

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
  const { school, activeSession } = useSchoolContext();
  const [logoFailed, setLogoFailed] = useState(false);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {};
    for (const g of DASHBOARD_NAV_GROUPS) {
      defaults[g.id] = g.defaultOpen;
    }
    return defaults;
  });

  // Restore saved accordion states on mount (client-only to avoid hydration mismatch)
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

  // Always keep the active route's group expanded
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

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#0B1120] text-slate-200">
      {/* Subtle Top Indigo Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 left-1/2 h-48 w-64 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl"
      />

      {/* Dynamic School Brand Header */}
      <div className="relative border-b border-white/10 px-4 py-4">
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
              className="h-10 w-10 shrink-0 rounded-xl bg-white object-cover ring-2 ring-white/15 transition group-hover:ring-indigo-400/50"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 ring-1 ring-white/15">
              {getSchoolInitials(displaySchoolName)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-semibold leading-snug text-white">
              {displaySchoolName}
            </p>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="inline-flex items-center rounded-md bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-indigo-300 ring-1 ring-inset ring-white/10">
                {school.school_code}
              </span>
            </div>
          </div>
        </Link>
      </div>

      {/* Collapsible Grouped Navigation */}
      <nav
        aria-label="School ERP Navigation"
        className="sidebar-scroll relative flex-1 space-y-2.5 overflow-y-auto px-3 py-4"
      >
        {DASHBOARD_NAV_GROUPS.map((group) => {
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
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400 transition hover:bg-white/[0.04] hover:text-slate-200"
              >
                <span className={groupHasActive ? "text-indigo-300" : ""}>
                  {group.title}
                </span>
                <ChevronDown
                  className={`h-3 w-3 text-slate-500 transition-transform duration-200 ${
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
                          onClick={onNavigate}
                          title={item.comingSoon ? "Coming soon" : undefined}
                          className={`group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-150 ${
                            active
                              ? "bg-gradient-to-r from-indigo-600/90 to-indigo-500/40 text-white shadow-sm shadow-indigo-950/50 ring-1 ring-inset ring-indigo-400/30"
                              : item.comingSoon
                                ? "text-slate-500 hover:bg-white/[0.04] hover:text-slate-300"
                                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                          }`}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-indigo-300 shadow-[0_0_8px_rgba(165,180,252,0.8)]"
                            />
                          )}
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-colors ${
                              active
                                ? "text-white"
                                : item.comingSoon
                                  ? "text-slate-600 group-hover:text-slate-400"
                                  : "text-slate-400 group-hover:text-indigo-300"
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

      {/* Compact Footer */}
      <div className="relative border-t border-white/10 bg-black/20 px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Active Session
            </p>
            <p className="truncate font-mono text-xs font-semibold tabular-nums text-slate-200">
              {activeSession?.name ?? "Not Set"}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-1 text-[10px] font-semibold text-indigo-300 ring-1 ring-inset ring-indigo-400/25">
            <Sparkles className="h-2.5 w-2.5" />
            NeoZyntra
          </span>
        </div>
      </div>
    </div>
  );
}
