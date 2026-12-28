"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Award,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  IndianRupee,
  Info,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  UserPlus,
  Users,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { SyncStatusIndicator } from "@/components/offline/SyncStatusIndicator";
import { useTheme } from "@/components/theme/ThemeProvider";
import { toTitleCase } from "@/lib/format/text";
import { formatRoleLabel } from "@/types/auth";
import { useSchoolContext } from "./SchoolContextProvider";

interface TopbarProps {
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
}

function compactSessionLabel(name: string): string {
  // Turn "2026-2027" into "2026-27" on narrow mobile headers
  const m = name.match(/^(\d{4})-(\d{4})$/);
  return m ? `${m[1]}-${m[2].slice(2)}` : name;
}

export function Topbar({ onOpenMobileMenu, onOpenSearch }: TopbarProps) {
  const { school, sessions, activeSessionId, setActiveSessionId, profile } =
    useSchoolContext();
  const { resolvedTheme, toggleLightDark } = useTheme();

  const [quickOpen, setQuickOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const quickRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!quickOpen && !profileOpen) return;
    function onClickOutside(e: MouseEvent) {
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) {
        setQuickOpen(false);
      }
      if (
        profileRef.current &&
        !profileRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [quickOpen, profileOpen]);

  const canAdmin = profile.role === "school_admin";
  const canFees =
    profile.role === "school_admin" || profile.role === "accountant";
  const canAttendance =
    profile.role === "school_admin" || profile.role === "teacher";

  const displayName = toTitleCase(profile.full_name) || profile.email || "User";
  const initials = displayName.slice(0, 1).toUpperCase();

  const quickItems = [
    ...(canAdmin
      ? [
          {
            label: "New Admission",
            href: "/dashboard/admissions",
            icon: UserPlus,
            color: "text-indigo-600 bg-indigo-50",
          },
        ]
      : []),
    ...(canFees
      ? [
          {
            label: "Collect Fee",
            href: "/dashboard/fees",
            icon: IndianRupee,
            color: "text-emerald-600 bg-emerald-50",
          },
        ]
      : []),
    ...(canAttendance
      ? [
          {
            label: "Mark Attendance",
            href: "/dashboard/attendance",
            icon: ClipboardCheck,
            color: "text-sky-600 bg-sky-50",
          },
        ]
      : []),
    ...(canAdmin
      ? [
          {
            label: "Create Exam",
            href: "/dashboard/exams",
            icon: Award,
            color: "text-amber-600 bg-amber-50",
          },
          {
            label: "Add Teacher",
            href: "/dashboard/teachers",
            icon: Users,
            color: "text-violet-600 bg-violet-50",
          },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-3 backdrop-blur-md print:hidden sm:h-16 sm:gap-3 sm:px-6">
      {/* Left: Mobile Menu + Compact Session Switcher */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 items-center gap-1.5">
          <div className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 xl:flex">
            <CalendarRange className="h-3.5 w-3.5 text-slate-400" />
            <span>Session</span>
          </div>
          {sessions.length > 0 ? (
            <select
              aria-label="Select Academic Session"
              value={activeSessionId ?? ""}
              onChange={(e) => setActiveSessionId(e.target.value)}
              className="max-w-[116px] truncate rounded-xl border border-slate-200 bg-slate-50/80 px-2 py-1.5 text-xs font-semibold tabular-nums text-slate-800 transition hover:bg-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:max-w-none sm:px-2.5"
            >
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {compactSessionLabel(session.name)}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700">
              No Session
            </span>
          )}
        </div>
      </div>

      {/* Center: Desktop Command Search Trigger */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="hidden max-w-md flex-1 items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 py-2 text-xs text-slate-500 shadow-[inset_0_1px_1px_rgba(15,23,42,0.03)] transition hover:border-indigo-300 hover:bg-white md:flex"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate">
            Search students, teachers, receipts...
          </span>
        </span>
        <kbd className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
          Ctrl K
        </kbd>
      </button>

      {/* Right: Sync Status, Mobile Search Icon, Theme Toggle (Desktop), + Quick Add, Avatar Dropdown */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <SyncStatusIndicator schoolId={school.id} role={profile.role} />

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Open command search"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 md:hidden"
        >
          <Search className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={toggleLightDark}
          aria-label="Toggle dark mode"
          title={
            resolvedTheme === "dark"
              ? "Switch to Light Mode"
              : "Switch to Dark Mode"
          }
          className="hidden h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 md:inline-flex"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>

        {quickItems.length > 0 && (
          <div className="relative" ref={quickRef}>
            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setQuickOpen((v) => !v);
              }}
              aria-label="Quick Add"
              className="nz-accent-btn inline-flex h-9 items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-semibold shadow-sm transition sm:px-3"
            >
              <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Quick Add</span>
              <ChevronDown className="hidden h-3 w-3 opacity-80 sm:inline" />
            </button>

            {quickOpen && (
              <div className="absolute right-0 mt-2 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/15">
                {quickItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setQuickOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                    >
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-md ${item.color}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* User Avatar Dropdown (Houses Logout, Theme Toggle, Settings, About ERP cleanly) */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setQuickOpen(false);
              setProfileOpen((v) => !v);
            }}
            aria-label="Account menu"
            className="flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/80 p-1 transition hover:border-slate-300 sm:pr-3"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-slate-900 to-indigo-900 text-[11px] font-bold text-white">
              {initials}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block max-w-[110px] truncate text-xs font-semibold text-slate-800">
                {displayName}
              </span>
              <span className="block text-[10px] font-medium text-indigo-600">
                {formatRoleLabel(profile.role)}
              </span>
            </span>
            <ChevronDown className="hidden h-3 w-3 text-slate-400 sm:block" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/15">
              <div className="border-b border-slate-100 px-2.5 pb-2.5 pt-1">
                <p className="truncate text-xs font-bold text-slate-900">
                  {displayName}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {profile.email}
                </p>
                <span className="mt-1 inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                  {formatRoleLabel(profile.role)}
                </span>
              </div>

              <div className="my-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    toggleLightDark();
                    setProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="h-4 w-4 text-amber-500" />
                  ) : (
                    <Moon className="h-4 w-4 text-slate-500" />
                  )}
                  <span>
                    {resolvedTheme === "dark" ? "Light Mode" : "Dark Mode"}
                  </span>
                </button>
                <Link
                  href="/dashboard/settings"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <Settings className="h-4 w-4 text-slate-500" />
                  <span>School Settings</span>
                </Link>
                <Link
                  href="/dashboard/about"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <Info className="h-4 w-4 text-slate-500" />
                  <span>About ERP</span>
                </Link>
              </div>

              <div className="border-t border-slate-100 pt-2">
                <LogoutButton variant="light" fullWidth />
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
