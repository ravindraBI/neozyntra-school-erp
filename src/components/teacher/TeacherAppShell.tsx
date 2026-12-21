"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BookOpenText,
  ClipboardCheck,
  Home,
  LayoutGrid,
  Moon,
  RefreshCw,
  Sun,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { useTheme } from "@/components/theme/ThemeProvider";
import type { TeacherContextPayload } from "@/lib/auth/require-teacher";
import { toTitleCase } from "@/lib/format/text";

interface TeacherClientCtx extends TeacherContextPayload {
  refreshTick: number;
  triggerRefresh: () => void;
}

const TeacherCtx = createContext<TeacherClientCtx | null>(null);

export function useTeacherContext(): TeacherClientCtx {
  const v = useContext(TeacherCtx);
  if (!v) {
    throw new Error("useTeacherContext must be used inside TeacherAppShell");
  }
  return v;
}

const TABS = [
  { href: "/teacher", label: "Home", icon: Home, exact: true },
  {
    href: "/teacher/attendance",
    label: "Attendance",
    icon: ClipboardCheck,
    exact: false,
  },
  { href: "/teacher/marks", label: "Marks", icon: Award, exact: false },
  { href: "/teacher/diary", label: "Diary", icon: BookOpenText, exact: false },
  { href: "/teacher/more", label: "More", icon: LayoutGrid, exact: false },
] as const;

export function TeacherAppShell({
  initialContext,
  children,
}: {
  initialContext: TeacherContextPayload;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { resolvedTheme, toggleLightDark } = useTheme();
  const [refreshTick, setRefreshTick] = useState(0);
  const [spinning, setSpinning] = useState(false);

  const { school, teacher } = initialContext;
  const displayTeacher = toTitleCase(teacher.full_name) || teacher.full_name;
  const displaySchool = toTitleCase(school.name) || school.name;

  function triggerRefresh() {
    setSpinning(true);
    setRefreshTick((t) => t + 1);
    window.setTimeout(() => setSpinning(false), 600);
  }

  return (
    <TeacherCtx.Provider
      value={{ ...initialContext, refreshTick, triggerRefresh }}
    >
      <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#090D16]">
        {/* Mobile App Centered Frame on Desktop, Full-width on Phone */}
        <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col bg-[#F6F8FC] shadow-2xl shadow-slate-950/10 dark:bg-[#090D16]">
          {/* Sticky Top App Bar */}
          <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/90 px-3.5 py-2.5 backdrop-blur-lg dark:border-slate-800 dark:bg-[#0B1120]/90">
            <div className="flex min-w-0 items-center gap-2.5">
              {school.logo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={school.logo_url}
                  alt={displaySchool}
                  className="h-9 w-9 shrink-0 rounded-xl bg-white object-contain ring-1 ring-slate-200"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-xs font-black text-white">
                  {displaySchool.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                  {displayTeacher}
                </p>
                <p className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {teacher.specialization || teacher.designation} ·{" "}
                  <span className="font-mono">{teacher.emp_code}</span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={triggerRefresh}
                aria-label="Refresh data"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${spinning ? "animate-spin" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={toggleLightDark}
                aria-label="Toggle theme"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
              </button>
              <div className="hidden sm:block">
                <LogoutButton variant="light" />
              </div>
            </div>
          </header>

          {/* Main Scrollable Content */}
          <main className="flex-1 px-3.5 py-4 pb-24">{children}</main>

          {/* Persistent 5-Tab Mobile Bottom Navigation */}
          <nav
            aria-label="Teacher App Navigation"
            className="fixed bottom-0 left-1/2 z-30 flex w-full max-w-lg -translate-x-1/2 items-center justify-around border-t border-slate-200/80 bg-white/95 px-1 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-lg dark:border-slate-800 dark:bg-[#0B1120]/95"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = t.exact
                ? pathname === t.href
                : pathname === t.href || pathname.startsWith(`${t.href}/`);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
                    active
                      ? "text-indigo-600 dark:text-indigo-400"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{t.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </TeacherCtx.Provider>
  );
}
