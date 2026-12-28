"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CalendarClock,
  ClipboardCheck,
  IndianRupee,
  LayoutDashboard,
  Menu,
  Plus,
  UserPlus,
  UserRoundCog,
  X,
} from "lucide-react";
import { CommandPalette } from "./CommandPalette";
import { OfflineCacheHydrator } from "@/components/offline/OfflineCacheHydrator";
import { PlatformAnnouncementBanner } from "./PlatformAnnouncementBanner";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

interface DashboardShellProps {
  children: ReactNode;
  announcementBanner?: string | null;
}

const FAB_ACTIONS = [
  {
    label: "Collect Fee",
    href: "/dashboard/fees",
    icon: IndianRupee,
    color: "bg-emerald-50 text-emerald-600",
  },
  {
    label: "Mark Attendance",
    href: "/dashboard/attendance",
    icon: ClipboardCheck,
    color: "bg-sky-50 text-sky-600",
  },
  {
    label: "New Admission",
    href: "/dashboard/admissions",
    icon: UserPlus,
    color: "bg-indigo-50 text-indigo-600",
  },
  {
    label: "Assign Proxy",
    href: "/dashboard/substitutes",
    icon: UserRoundCog,
    color: "bg-amber-50 text-amber-600",
  },
  {
    label: "Post Notice",
    href: "/dashboard/notices",
    icon: Bell,
    color: "bg-rose-50 text-rose-600",
  },
];

export function DashboardShell({
  children,
  announcementBanner,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setDrawerOpen(false);
        setSearchOpen(false);
        setFabOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navActive = (href: string) =>
    href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex min-h-screen bg-[#F4F6FB] dark:bg-[#090D16]">
      {/* Desktop Sidebar */}
      <aside className="hidden print:hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        <Sidebar />
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] print:hidden lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Sidebar Drawer */}
      <aside
        aria-label="Mobile Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transform shadow-2xl transition-transform duration-200 ease-out print:hidden lg:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
        >
          <X className="h-5 w-5" />
        </button>
        <Sidebar onNavigate={() => setDrawerOpen(false)} />
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col print:pl-0 lg:pl-64">
        <Topbar
          onOpenMobileMenu={() => setDrawerOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />

        {announcementBanner && (
          <PlatformAnnouncementBanner message={announcementBanner} />
        )}

        <main className="flex-1 px-4 py-5 pb-28 print:p-0 sm:px-6 md:pb-8 lg:px-7">
          {children}
        </main>
      </div>

      {/* Quick Action Bottom Sheet (Mobile FAB) */}
      {fabOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/45 p-3 pb-24 backdrop-blur-[2px] print:hidden md:hidden"
          onClick={() => setFabOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Quick Actions
              </p>
              <button
                type="button"
                onClick={() => setFabOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {FAB_ACTIONS.map((a) => {
                const Icon = a.icon;
                return (
                  <Link
                    key={a.href}
                    href={a.href}
                    onClick={() => setFabOpen(false)}
                    className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-xs font-bold text-slate-800 transition hover:bg-indigo-50 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100"
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${a.color}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span>{a.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Principal Mobile Floating Bottom Dock with Center + FAB */}
      <nav
        aria-label="Mobile Floating Dock"
        className="fixed inset-x-3 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-around rounded-3xl border border-slate-200/80 bg-white/95 px-2 py-2 shadow-xl shadow-slate-900/10 backdrop-blur-xl print:hidden dark:border-slate-800 dark:bg-[#0F172A]/95 md:hidden"
      >
        <Link
          href="/dashboard"
          prefetch={true}
          className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
            navActive("/dashboard")
              ? "text-[#3B5BFD] dark:text-indigo-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Home</span>
        </Link>

        <Link
          href="/dashboard/timetable"
          prefetch={true}
          className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
            navActive("/dashboard/timetable")
              ? "text-[#3B5BFD] dark:text-indigo-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          <CalendarClock className="h-5 w-5" />
          <span>Live Grid</span>
        </Link>

        {/* Elevated Center Indigo + FAB */}
        <button
          type="button"
          onClick={() => setFabOpen((v) => !v)}
          aria-label="Quick actions"
          className="-mt-7 flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] text-white shadow-lg shadow-indigo-500/40 ring-4 ring-[#F4F6FB] transition active:scale-95 dark:ring-[#090D16]"
        >
          <Plus
            className={`h-6 w-6 transition-transform duration-200 ${
              fabOpen ? "rotate-45" : ""
            }`}
          />
        </button>

        <Link
          href="/dashboard/fees"
          prefetch={true}
          className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
            navActive("/dashboard/fees")
              ? "text-[#3B5BFD] dark:text-indigo-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          <IndianRupee className="h-5 w-5" />
          <span>Fees</span>
        </Link>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold text-slate-500 transition dark:text-slate-400"
        >
          <Menu className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Global Ctrl+K Command Palette */}
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      <OfflineCacheHydrator />
    </div>
  );
}
