"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  CalendarCheck2,
  ChevronDown,
  Grid2x2,
  Home,
  IndianRupee,
  LogOut,
  Moon,
  Sun,
} from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";
import { getFirstNameTitleCase, toTitleCase } from "@/lib/format/text";
import type { PortalChildSummary, PortalSessionContext } from "@/types/portal";

interface PortalClientContextValue extends PortalSessionContext {
  activeStudentId: string;
  activeChild: PortalChildSummary;
  setActiveStudentId: (id: string) => void;
  markPinSet: () => void;
}

const PortalClientCtx = createContext<PortalClientContextValue | null>(null);

export function usePortalContext(): PortalClientContextValue {
  const val = useContext(PortalClientCtx);
  if (!val) {
    throw new Error("usePortalContext must be used inside PortalShell");
  }
  return val;
}

const STORAGE_KEY = "nz_portal_active_child_v1";

export function PortalShell({
  initialContext,
  children,
}: {
  initialContext: PortalSessionContext;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, toggleLightDark } = useTheme();

  const [family, setFamily] = useState(initialContext.family);
  const [activeStudentId, setActiveStudentIdState] = useState<string>(
    initialContext.lockedStudentId || initialContext.children[0]?.id || ""
  );
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Restore last selected sibling for multi-child parent sessions
  useEffect(() => {
    if (initialContext.mode === "student") return;
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved && initialContext.children.some((c) => c.id === saved)) {
        setActiveStudentIdState(saved);
      }
    } catch {
      // ignore storage access issues
    }
  }, [initialContext.mode, initialContext.children]);

  const setActiveStudentId = useCallback(
    (id: string) => {
      if (initialContext.mode === "student") return;
      if (!initialContext.children.some((c) => c.id === id)) return;
      setActiveStudentIdState(id);
      setSwitcherOpen(false);
      try {
        sessionStorage.setItem(STORAGE_KEY, id);
      } catch {
        // ignore
      }
    },
    [initialContext.mode, initialContext.children]
  );

  const markPinSet = useCallback(() => {
    setFamily((f) => ({ ...f, has_pin: true }));
  }, []);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await fetch("/api/portal/auth/logout", { method: "POST" });
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    } finally {
      router.replace("/portal/login");
      router.refresh();
    }
  }

  const activeChild =
    initialContext.children.find((c) => c.id === activeStudentId) ??
    initialContext.children[0];

  const isParent = initialContext.mode === "parent";
  const hasMultipleSiblings = isParent && initialContext.children.length > 1;
  const displaySchool =
    toTitleCase(initialContext.school.name) || initialContext.school.name;

  const navItems = [
    { label: "Home", href: "/portal", icon: Home, exact: true },
    { label: "Attendance", href: "/portal/attendance", icon: CalendarCheck2, exact: false },
    ...(isParent
      ? [{ label: "Fees", href: "/portal/fees", icon: IndianRupee, exact: false }]
      : []),
    { label: "Academics", href: "/portal/academics", icon: Award, exact: false },
    { label: "More", href: "/portal/more", icon: Grid2x2, exact: false },
  ];

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <PortalClientCtx.Provider
      value={{
        ...initialContext,
        family,
        activeStudentId: activeChild?.id ?? activeStudentId,
        activeChild,
        setActiveStudentId,
        markPinSet,
      }}
    >
      <div className="min-h-screen bg-[#F5F7FF] dark:bg-[#0B1120] print:bg-white">
        <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col bg-[#F5F7FF] dark:bg-[#0B1120] sm:shadow-2xl sm:shadow-slate-950/10 print:max-w-none print:bg-white print:shadow-none">
          {/* Sticky Top Bar */}
          <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200/60 bg-[#F5F7FF]/92 px-3.5 py-2.5 backdrop-blur-lg dark:border-slate-800/80 dark:bg-[#0B1120]/92 print:hidden">
            <div className="flex min-w-0 items-center gap-2.5">
              {initialContext.school.logo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={initialContext.school.logo_url}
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
                <p className="truncate text-xs font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {displaySchool}
                </p>
                <p className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {isParent ? "Parent Portal" : "Student Portal"}
                  {initialContext.session ? ` · ${initialContext.session.name}` : ""}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {/* Sibling Switcher Pill */}
              {hasMultipleSiblings && activeChild && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSwitcherOpen((v) => !v)}
                    className="inline-flex max-w-[116px] items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 shadow-xs transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                    title="Switch child"
                  >
                    <span className="truncate">
                      {getFirstNameTitleCase(activeChild.full_name)}
                    </span>
                    <ChevronDown className="h-3 w-3 shrink-0" />
                  </button>

                  {switcherOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setSwitcherOpen(false)}
                      />
                      <div className="absolute right-0 z-50 mt-1.5 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                        <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Select Child
                        </p>
                        {initialContext.children.map((c) => {
                          const selected = c.id === activeChild.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setActiveStudentId(c.id)}
                              className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                                selected
                                  ? "bg-indigo-50 font-bold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                                  : "text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                              }`}
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-indigo-100 text-[10px] font-black text-indigo-700 dark:bg-indigo-900 dark:text-indigo-200">
                                {c.photo_url ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={c.photo_url}
                                    alt={c.full_name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  c.full_name.slice(0, 1).toUpperCase()
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate">
                                  {toTitleCase(c.full_name)}
                                </span>
                                <span className="block truncate text-[10px] font-normal text-slate-500">
                                  {c.class_label}
                                  {c.roll_no ? ` · Roll ${c.roll_no}` : ""}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={toggleLightDark}
                aria-label="Toggle Light/Dark theme"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-label="Logout"
                title="Logout"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-rose-900 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </header>

          {/* Main View */}
          <main className="flex-1 px-4 py-3.5 pb-28 print:p-0">{children}</main>

          {/* Floating Mobile Bottom Navigation */}
          <nav
            aria-label="Portal Navigation"
            className="fixed bottom-[max(0.625rem,env(safe-area-inset-bottom))] left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-[calc(32rem-1.5rem)] -translate-x-1/2 items-center justify-around rounded-3xl border border-slate-200/80 bg-white/95 px-2 py-2 shadow-xl shadow-slate-900/10 backdrop-blur-xl dark:border-slate-800 dark:bg-[#0F172A]/95 print:hidden"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1 text-[10px] font-bold transition ${
                    active
                      ? "bg-indigo-50/90 text-[#3B5BFD] dark:bg-indigo-950/60 dark:text-indigo-400"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </PortalClientCtx.Provider>
  );
}
