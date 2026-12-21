"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock,
  ClipboardCheck,
  IndianRupee,
  LayoutDashboard,
  Menu,
  X,
} from "lucide-react";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

interface DashboardShellProps {
  children: ReactNode;
}

export function DashboardShell({ children }: DashboardShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Global Ctrl+K / Cmd+K shortcut + Escape to close drawer
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setDrawerOpen(false);
        setSearchOpen(false);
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
    <div className="flex min-h-screen bg-[#F6F8FC] dark:bg-[#090D16]">
      {/* Desktop Sidebar */}
      <aside className="hidden print:hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:shadow-xl lg:shadow-slate-950/20">
        <Sidebar />
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[1px] print:hidden lg:hidden"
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
          className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
        <Sidebar onNavigate={() => setDrawerOpen(false)} />
      </aside>

      {/* Main Content Area (extra bottom padding on mobile for native bottom nav) */}
      <div className="flex min-w-0 flex-1 flex-col print:pl-0 lg:pl-64">
        <Topbar
          onOpenMobileMenu={() => setDrawerOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />

        <main className="flex-1 px-4 py-5 pb-24 print:p-0 sm:px-6 md:pb-6 lg:px-7">
          {children}
        </main>
      </div>

      {/* Principal / Admin Native Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200/80 bg-white/90 px-1 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-lg print:hidden dark:border-slate-800 dark:bg-[#0B1120]/90 md:hidden"
      >
        <Link
          href="/dashboard"
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
            navActive("/dashboard")
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Home</span>
        </Link>
        <Link
          href="/dashboard/timetable"
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
            navActive("/dashboard/timetable")
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          <CalendarClock className="h-5 w-5" />
          <span>Live Grid</span>
        </Link>
        <Link
          href="/dashboard/attendance"
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
            navActive("/dashboard/attendance")
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          <ClipboardCheck className="h-5 w-5" />
          <span>Attendance</span>
        </Link>
        <Link
          href="/dashboard/fees"
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
            navActive("/dashboard/fees")
              ? "text-indigo-600 dark:text-indigo-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          <IndianRupee className="h-5 w-5" />
          <span>Fees</span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold text-slate-500 transition dark:text-slate-400"
        >
          <Menu className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Global Ctrl+K Command Palette */}
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
