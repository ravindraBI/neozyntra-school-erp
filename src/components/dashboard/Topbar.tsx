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
          },
        ]
      : []),
    ...(canFees
      ? [
          {
            label: "Collect Fee",
            href: "/dashboard/fees",
            icon: IndianRupee,
          },
        ]
      : []),
    ...(canAttendance
      ? [
          {
            label: "Mark Attendance",
            href: "/dashboard/attendance",
            icon: ClipboardCheck,
          },
        ]
      : []),
    ...(canAdmin
      ? [
          {
            label: "Create Exam",
            href: "/dashboard/exams",
            icon: Award,
          },
          {
            label: "Add Teacher",
            href: "/dashboard/teachers",
            icon: Users,
          },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E4E4E7] bg-white/95 px-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-md transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-[#262626] dark:bg-[#121212]/95 dark:shadow-[0_1px_2px_rgba(0,0,0,0.45)] print:hidden sm:h-16 sm:gap-3 sm:px-6">
      {/* Left: Mobile Menu + Compact Session Switcher */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[background-color,border-color,transform] duration-150 hover:border-[#D4D4D8] hover:bg-[#FAFAFA] active:scale-[0.985] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-none dark:hover:border-[#3F3F46] dark:hover:bg-[#222222] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 items-center gap-1.5">
          <div className="hidden items-center gap-1.5 text-xs font-medium text-[#666666] dark:text-[#A1A1AA] xl:flex">
            <CalendarRange className="h-3.5 w-3.5 text-[#737373] dark:text-[#71717A]" />
            <span>Session</span>
          </div>
          {sessions.length > 0 ? (
            <select
              aria-label="Select Academic Session"
              value={activeSessionId ?? ""}
              onChange={(e) => setActiveSessionId(e.target.value)}
              className="h-9 max-w-[116px] truncate rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 text-xs font-semibold tabular-nums text-[#171717] shadow-[inset_0_1px_1px_rgba(0,0,0,0.02)] transition-colors duration-150 hover:border-[#D4D4D8] hover:bg-[#F3F4F6] focus:border-[#171717] focus:outline-none dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-none dark:hover:border-[#3F3F46] dark:hover:bg-[#222222] dark:focus:border-[#52525B] sm:max-w-none sm:px-3"
            >
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {compactSessionLabel(session.name)}
                </option>
              ))}
            </select>
          ) : (
            <span className="inline-flex h-9 items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
              No Session
            </span>
          )}
        </div>
      </div>

      {/* Center: Desktop Command Search Trigger */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="hidden h-9 max-w-md flex-1 items-center justify-between gap-3 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 text-xs text-[#666666] shadow-[inset_0_1px_1px_rgba(0,0,0,0.025)] transition-colors duration-150 hover:border-[#D4D4D8] hover:bg-white md:flex dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#A1A1AA] dark:shadow-none dark:hover:border-[#3F3F46] dark:hover:bg-[#202020]"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0 text-[#737373] dark:text-[#71717A]" />
          <span className="truncate">
            Search students, teachers, receipts...
          </span>
        </span>
        <kbd className="shrink-0 rounded border border-[#E4E4E7] bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#737373] dark:border-[#3F3F46] dark:bg-[#121212] dark:text-[#A1A1AA]">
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
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#666666] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[background-color,border-color,color,transform] duration-150 hover:border-[#D4D4D8] hover:bg-[#FAFAFA] hover:text-[#171717] active:scale-[0.985] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#A1A1AA] dark:shadow-none dark:hover:border-[#3F3F46] dark:hover:bg-[#222222] dark:hover:text-[#F5F5F5] md:hidden"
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
          className="hidden h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#666666] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[background-color,border-color,color,transform] duration-150 hover:border-[#D4D4D8] hover:bg-[#FAFAFA] hover:text-[#171717] active:scale-[0.985] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-none dark:hover:border-[#3F3F46] dark:hover:bg-[#222222] md:inline-flex"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4" />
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
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs font-semibold text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[background-color,border-color,color,transform] duration-150 hover:border-[#D4D4D8] hover:bg-[#FAFAFA] active:scale-[0.985] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] dark:hover:border-[#3F3F46] dark:hover:bg-[#222222] sm:px-3"
            >
              <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Quick Add</span>
              <ChevronDown className="hidden h-3 w-3 text-[#737373] dark:text-[#A1A1AA] sm:inline" />
            </button>

            {quickOpen && (
              <div className="animate-ui-modal absolute right-0 mt-2 w-52 overflow-hidden rounded-xl border border-[#E4E4E7] bg-white p-1.5 shadow-[var(--shadow-elevated)] dark:border-[#262626] dark:bg-[#1A1A1A]">
                {quickItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setQuickOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#171717] transition-colors duration-150 hover:bg-[#F3F4F6] dark:text-[#F5F5F5] dark:hover:bg-[#262626]"
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[#E4E4E7] bg-[#FAFAFA] text-[#171717] dark:border-[#3F3F46] dark:bg-[#121212] dark:text-[#F5F5F5]">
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
            className="inline-flex h-9 items-center gap-2 rounded-full border border-[#E4E4E7] bg-white p-1 text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[background-color,border-color,color,transform] duration-150 hover:border-[#D4D4D8] hover:bg-[#FAFAFA] active:scale-[0.985] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] dark:hover:border-[#3F3F46] dark:hover:bg-[#222222] sm:pr-3"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#171717] text-[11px] font-bold text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]">
              {initials}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block max-w-[110px] truncate text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                {displayName}
              </span>
              <span className="block text-[10px] font-medium text-[#737373] dark:text-[#A1A1AA]">
                {formatRoleLabel(profile.role)}
              </span>
            </span>
            <ChevronDown className="hidden h-3 w-3 text-[#737373] dark:text-[#A1A1AA] sm:block" />
          </button>

          {profileOpen && (
            <div className="animate-ui-modal absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-[#E4E4E7] bg-white p-2 shadow-[var(--shadow-elevated)] dark:border-[#262626] dark:bg-[#1A1A1A]">
              <div className="border-b border-[#E4E4E7] px-2.5 pb-2.5 pt-1 dark:border-[#262626]">
                <p className="truncate text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                  {displayName}
                </p>
                <p className="truncate text-[11px] text-[#666666] dark:text-[#A1A1AA]">
                  {profile.email}
                </p>
                <span className="mt-1.5 inline-flex rounded-md border border-[#E4E4E7] bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold text-[#171717] dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5]">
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
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#171717] transition-colors duration-150 hover:bg-[#F3F4F6] dark:text-[#F5F5F5] dark:hover:bg-[#262626]"
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="h-4 w-4 text-[#666666] dark:text-[#A1A1AA]" />
                  ) : (
                    <Moon className="h-4 w-4 text-[#666666] dark:text-[#A1A1AA]" />
                  )}
                  <span>
                    {resolvedTheme === "dark" ? "Light Mode" : "Dark Mode"}
                  </span>
                </button>
                <Link
                  href="/dashboard/settings"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#171717] transition-colors duration-150 hover:bg-[#F3F4F6] dark:text-[#F5F5F5] dark:hover:bg-[#262626]"
                >
                  <Settings className="h-4 w-4 text-[#666666] dark:text-[#A1A1AA]" />
                  <span>School Settings</span>
                </Link>
                <Link
                  href="/dashboard/about"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#171717] transition-colors duration-150 hover:bg-[#F3F4F6] dark:text-[#F5F5F5] dark:hover:bg-[#262626]"
                >
                  <Info className="h-4 w-4 text-[#666666] dark:text-[#A1A1AA]" />
                  <span>About ERP</span>
                </Link>
              </div>

              <div className="border-t border-[#E4E4E7] pt-2 dark:border-[#262626]">
                <LogoutButton variant="light" fullWidth />
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
