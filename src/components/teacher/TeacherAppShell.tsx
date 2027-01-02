"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import {
  Award,
  Bell,
  BookOpenText,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Home,
  Plus,
  User,
  X,
} from "lucide-react";
import type { TeacherContextPayload } from "@/lib/auth/require-teacher";
import { SyncStatusIndicator } from "@/components/offline/SyncStatusIndicator";
import {
  getCachedOfflineAuth,
  saveCachedOfflineAuth,
} from "@/lib/offline/authCache";
import { APP_PAGES_CACHE_NAME } from "@/lib/offline/logout";
import { getFirstNameTitleCase, toTitleCase } from "@/lib/format/text";

interface TeacherClientCtx extends TeacherContextPayload {
  refreshTick: number;
  triggerRefresh: () => void;
  setTeacherPhotoUrl: (url: string) => void;
}

const TeacherCtx = createContext<TeacherClientCtx | null>(null);

export function useTeacherContext(): TeacherClientCtx {
  const v = useContext(TeacherCtx);
  if (!v) {
    throw new Error("useTeacherContext must be used inside TeacherAppShell");
  }
  return v;
}

const FAB_ITEMS = [
  {
    label: "Take Attendance",
    href: "/teacher/attendance",
    icon: ClipboardCheck,
    color: "bg-sky-50 text-sky-600",
    span: "",
  },
  {
    label: "Add Daily Logbook",
    href: "/teacher/diary?tab=logbook",
    icon: ClipboardList,
    color: "bg-emerald-50 text-emerald-600",
    span: "",
  },
  {
    label: "Enter Exam Marks",
    href: "/teacher/marks",
    icon: Award,
    color: "bg-amber-50 text-amber-600",
    span: "",
  },
  {
    label: "Post Class Notice",
    href: "/teacher/diary?tab=notices",
    icon: Bell,
    color: "bg-rose-50 text-rose-600",
    span: "",
  },
  {
    label: "Question Paper",
    href: "/teacher/papers",
    icon: FileText,
    color: "bg-violet-50 text-violet-600",
    span: "col-span-2",
  },
];

function getIstGreeting(): string {
  const h = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(new Date())
  );
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

export function TeacherAppShell({
  initialContext,
  children,
}: {
  initialContext: TeacherContextPayload;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [refreshTick, setRefreshTick] = useState(0);
  const [fabOpen, setFabOpen] = useState(false);
  const [effectiveUser, setEffectiveUser] = useState(initialContext.user);
  const [effectiveSchool, setEffectiveSchool] = useState(initialContext.school);
  const [teacherPhotoUrl, setTeacherPhotoUrl] = useState<string | null>(
    initialContext.teacher.photo_url
  );

  useEffect(() => {
    setTeacherPhotoUrl(initialContext.teacher.photo_url);
  }, [initialContext.teacher.photo_url]);

  const school = effectiveSchool;
  const teacher = {
    ...initialContext.teacher,
    photo_url: teacherPhotoUrl,
  };

  // Keep minimal teacher identity cached & warm Teacher Attendance shell into nz-app-pages when online.
  // When SSR rendered an offline fallback, hydrate school_id/user_id from localStorage without overwriting it.
  useEffect(() => {
    if (initialContext.isOfflineFallback) {
      const cached = getCachedOfflineAuth();
      if (cached && cached.school_id) {
        if (cached.role === "school_admin") {
          router.replace("/dashboard");
          return;
        }
        setEffectiveSchool((prev) =>
          prev.id ? prev : { ...prev, id: cached.school_id }
        );
        setEffectiveUser((prev) =>
          prev.id ? prev : { ...prev, id: cached.user_id }
        );
      }
      const handleOnline = () => router.refresh();
      window.addEventListener("online", handleOnline);
      return () => window.removeEventListener("online", handleOnline);
    }

    if (school.id) {
      saveCachedOfflineAuth({
        userId: effectiveUser.id,
        schoolId: school.id,
        role: "teacher",
      });
    }

    if (
      typeof window === "undefined" ||
      typeof caches === "undefined" ||
      !navigator.onLine ||
      process.env.NODE_ENV !== "production"
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      caches
        .open(APP_PAGES_CACHE_NAME)
        .then(async (cache) => {
          for (const route of ["/teacher", "/teacher/attendance"]) {
            if (!navigator.onLine) break;
            const res = await fetch(route, { credentials: "same-origin" }).catch(
              () => null
            );
            if (res && res.status === 200 && !res.redirected) {
              await cache.put(route, res.clone()).catch(() => {});
            }
          }
        })
        .catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [initialContext.isOfflineFallback, effectiveUser.id, router, school.id]);
  const firstName = getFirstNameTitleCase(teacher.full_name);
  const displaySchool = toTitleCase(school.name) || school.name;
  const initials = (teacher.full_name || "T").slice(0, 1).toUpperCase();

  function triggerRefresh() {
    setRefreshTick((t) => t + 1);
    void mutate((key) => typeof key === "string" && key.startsWith("/api/teacher"));
  }

  const isActive = (href: string, exact = false) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const isPrintIsolated = pathname.startsWith("/teacher/report-cards");
  const isWideTeacherPage = pathname.startsWith("/teacher/papers");

  return (
    <TeacherCtx.Provider
      value={{
        ...initialContext,
        teacher,
        user: effectiveUser,
        school: effectiveSchool,
        refreshTick,
        triggerRefresh,
        setTeacherPhotoUrl,
      }}
    >
      {isPrintIsolated ? (
        <div className="min-h-screen bg-slate-100 p-2 sm:p-5 dark:bg-slate-950 print:bg-white print:p-0">
          <div className="mx-auto w-full max-w-[216mm] print:max-w-none">
            {children}
          </div>
        </div>
      ) : (
      <div className="min-h-screen bg-[#F5F7FF] dark:bg-[#0B1120] print:bg-white">
        <div
          className={`mx-auto flex min-h-screen w-full flex-col bg-[#F5F7FF] dark:bg-[#0B1120] sm:shadow-2xl sm:shadow-slate-950/10 print:max-w-none print:bg-white print:shadow-none ${
            isWideTeacherPage ? "max-w-5xl" : "max-w-lg"
          }`}
        >
          {/* Clean Airy Native Header */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-[#F5F7FF]/95 px-4 backdrop-blur-lg dark:bg-[#0B1120]/95 print:hidden">
            <div className="flex min-w-0 items-center gap-2.5">
              {school.logo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={school.logo_url}
                  alt={displaySchool}
                  className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5 dark:border-slate-700"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src="/brand/eduzyntra-icon.png"
                  alt="EduZyntra"
                  className="h-9 w-9 shrink-0 rounded-xl shadow-sm"
                />
              )}
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {getIstGreeting()}, {firstName}
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {teacher.specialization || teacher.designation} · {displaySchool}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <SyncStatusIndicator
                schoolId={school.id}
                role="teacher"
                compact
              />
              <Link
                href="/teacher/diary?tab=notices"
                aria-label="View notices"
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 shadow-xs transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
              </Link>
              <Link
                href="/teacher/more"
                aria-label="Teacher profile"
                className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] text-sm font-extrabold text-white shadow-md shadow-indigo-500/25 ring-2 ring-white dark:ring-slate-800"
              >
                {teacher.photo_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={teacher.photo_url}
                    alt={firstName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </Link>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 px-4 py-3 pb-28 print:p-0">{children}</main>

          {/* Quick Action Bottom Sheet */}
          {fabOpen && (
            <div
              className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/45 p-3 pb-24 backdrop-blur-[2px]"
              onClick={() => setFabOpen(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-[#111827]"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Teacher Quick Actions
                  </p>
                  <button
                    type="button"
                    onClick={() => setFabOpen(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {FAB_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        onClick={() => setFabOpen(false)}
                        className={`flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-xs font-bold text-slate-800 transition hover:bg-indigo-50 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100 ${item.span}`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${item.color}`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Floating Rounded Bottom Navigation with Center Elevated Indigo + FAB */}
          <nav
            aria-label="Teacher App Navigation"
            className="fixed bottom-[max(0.625rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-[calc(32rem-1.5rem)] -translate-x-1/2 items-center justify-around rounded-3xl border border-slate-200/80 bg-white/95 px-2 py-2 shadow-xl shadow-slate-900/10 backdrop-blur-xl dark:border-slate-800 dark:bg-[#0F172A]/95 print:hidden"
          >
            <Link
              href="/teacher"
              className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
                isActive("/teacher", true)
                  ? "text-[#3B5BFD] dark:text-indigo-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Home className="h-5 w-5" />
              <span>Home</span>
            </Link>

            <Link
              href="/teacher/attendance"
              className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
                isActive("/teacher/attendance")
                  ? "text-[#3B5BFD] dark:text-indigo-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <ClipboardCheck className="h-5 w-5" />
              <span>Attendance</span>
            </Link>

            {/* Elevated Center Indigo + FAB */}
            <button
              type="button"
              onClick={() => setFabOpen((v) => !v)}
              aria-label="Quick actions"
              className="-mt-7 flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] text-white shadow-lg shadow-indigo-500/40 ring-4 ring-[#F5F7FF] transition active:scale-95 dark:ring-[#0B1120]"
            >
              <Plus
                className={`h-6 w-6 transition-transform duration-200 ${
                  fabOpen ? "rotate-45" : ""
                }`}
              />
            </button>

            <Link
              href="/teacher/diary"
              className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
                isActive("/teacher/diary")
                  ? "text-[#3B5BFD] dark:text-indigo-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <BookOpenText className="h-5 w-5" />
              <span>Diary</span>
            </Link>

            <Link
              href="/teacher/more"
              className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
                isActive("/teacher/more")
                  ? "text-[#3B5BFD] dark:text-indigo-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <User className="h-5 w-5" />
              <span>Profile</span>
            </Link>
          </nav>
        </div>
      </div>
      )}
    </TeacherCtx.Provider>
  );
}
