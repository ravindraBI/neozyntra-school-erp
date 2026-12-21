"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Award,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  IndianRupee,
  Menu,
  Plus,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { toTitleCase } from "@/lib/format/text";
import { formatRoleLabel } from "@/types/auth";
import { useSchoolContext } from "./SchoolContextProvider";

interface TopbarProps {
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
}

export function Topbar({ onOpenMobileMenu, onOpenSearch }: TopbarProps) {
  const { sessions, activeSessionId, setActiveSessionId, profile } =
    useSchoolContext();
  const [quickOpen, setQuickOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!quickOpen) return;
    function onClickOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setQuickOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [quickOpen]);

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
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md print:hidden sm:px-6">
      {/* Left: Mobile Menu + Session Switcher */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 xl:flex">
            <CalendarRange className="h-3.5 w-3.5 text-slate-400" />
            <span>Session</span>
          </div>
          {sessions.length > 0 ? (
            <select
              aria-label="Select Academic Session"
              value={activeSessionId ?? ""}
              onChange={(e) => setActiveSessionId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-slate-800 transition hover:bg-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.name}
                  {session.is_current ? " (Current)" : ""}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
              No Session
            </span>
          )}
        </div>
      </div>

      {/* Center: Command Search Trigger */}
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

      {/* Right: Mobile Search Icon, + Quick Add, Avatar Pill, Logout */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Open command search"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 md:hidden"
        >
          <Search className="h-4 w-4" />
        </button>

        {quickItems.length > 0 && (
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setQuickOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quick Add</span>
              <ChevronDown className="h-3 w-3 opacity-80" />
            </button>

            {quickOpen && (
              <div className="absolute right-0 mt-2 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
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

        <div className="hidden items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/80 py-1 pl-1 pr-3 sm:flex">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-slate-900 to-indigo-900 text-[11px] font-bold text-white">
            {initials}
          </div>
          <div className="leading-tight">
            <p className="max-w-[120px] truncate text-xs font-semibold text-slate-800">
              {displayName}
            </p>
            <p className="text-[10px] font-medium text-indigo-600">
              {formatRoleLabel(profile.role)}
            </p>
          </div>
        </div>

        <LogoutButton variant="light" />
      </div>
    </header>
  );
}
