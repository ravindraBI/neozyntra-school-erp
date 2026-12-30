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
import { OfflineCacheHydrator } from "@/components/offline/OfflineCacheHydrator";
import { useTheme } from "@/components/theme/ThemeProvider";
import { CommandPalette } from "./CommandPalette";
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
    tint: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
  },
  {
    label: "Mark Attendance",
    href: "/dashboard/attendance",
    icon: ClipboardCheck,
    tint: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400",
  },
  {
    label: "New Admission",
    href: "/dashboard/admissions",
    icon: UserPlus,
    tint: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400",
  },
  {
    label: "Assign Proxy",
    href: "/dashboard/substitutes",
    icon: UserRoundCog,
    tint: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
  },
  {
    label: "Post Notice",
    href: "/dashboard/notices",
    icon: Bell,
    tint: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400",
  },
];

const LOCKED_DIRECTORY_PREFIXES = [
  "/dashboard/students",
  "/dashboard/parents",
  "/dashboard/fees",
  "/dashboard/teachers",
  "/dashboard/logs",
  "/dashboard/classes",
  "/dashboard/subjects",
  "/dashboard/tc",
  "/dashboard/accounts",
];

function isLockedDirectoryPath(pathname: string): boolean {
  return LOCKED_DIRECTORY_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function DashboardShell({
  children,
  announcementBanner,
}: DashboardShellProps) {
  const pathname = usePathname();
  const { sidebarCollapsed } = useTheme();
  const isLockedDirectory = isLockedDirectoryPath(pathname);
  // Keep print routes naturally scrollable even if nested under a directory route
  const lockViewport =
    isLockedDirectory &&
    !pathname.includes("/print") &&
    !pathname.includes("/receipt/") &&
    !pathname.includes("-print");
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
    <div
      data-app-shell="true"
      className="flex min-h-screen bg-[var(--surface-canvas)] text-[var(--text-primary)] transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] lg:h-screen lg:overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white"
    >
      {/* Desktop Collapsible Full-Hide Sidebar (Smooth 180ms transition) */}
      <aside
        data-app-sidebar="true"
        aria-hidden={sidebarCollapsed}
        className={`ui-sidebar-transition hidden overflow-hidden lg:flex lg:h-full lg:shrink-0 lg:flex-col print:hidden ${
          sidebarCollapsed
            ? "lg:w-0 lg:-translate-x-2 lg:opacity-0 lg:pointer-events-none"
            : "lg:w-64 lg:translate-x-0 lg:opacity-100"
        }`}
      >
        <div className="h-full w-64 shrink-0">
          <Sidebar showDesktopCollapse />
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          data-app-chrome="true"
          className="animate-ui-backdrop fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] print:hidden lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Sidebar Drawer */}
      <aside
        data-app-sidebar="true"
        aria-label="Mobile Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transform shadow-[var(--shadow-elevated)] transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] print:hidden lg:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[#64748B] transition-colors duration-150 hover:border-[var(--border)] hover:bg-[var(--surface-muted)] hover:text-[#0F172A] active:scale-[0.985] dark:text-[#A1A1AA] dark:hover:border-[#262626] dark:hover:bg-[#1A1A1A] dark:hover:text-[#F5F5F5]"
        >
          <X className="h-4 w-4" />
        </button>
        <Sidebar onNavigate={() => setDrawerOpen(false)} />
      </aside>

      {/* Main Workspace Column */}
      <div
        data-app-main-col="true"
        className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-hidden print:block print:h-auto print:overflow-visible"
      >
        <Topbar
          onOpenMobileMenu={() => setDrawerOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />

        {announcementBanner && (
          <PlatformAnnouncementBanner message={announcementBanner} />
        )}

        <main
          data-app-main="true"
          className={`sidebar-scroll flex-1 px-4 py-5 pb-28 sm:px-6 md:pb-8 lg:px-7 print:overflow-visible print:p-0 print:bg-white ${
            lockViewport
              ? "lg:flex lg:min-h-0 lg:flex-col lg:overflow-hidden lg:py-4"
              : "lg:overflow-y-auto"
          }`}
        >
          <div
            data-app-anim="true"
            key={pathname}
            className={`animate-ui-enter ${
              lockViewport ? "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" : ""
            }`}
          >
            {children}
          </div>
        </main>
      </div>

      {/* Quick Action Bottom Sheet (Mobile FAB) */}
      {fabOpen && (
        <div
          data-app-chrome="true"
          className="animate-ui-backdrop fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-3 pb-24 backdrop-blur-[2px] print:hidden md:hidden"
          onClick={() => setFabOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-ui-modal w-full max-w-md rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-elevated)] dark:border-[#262626] dark:bg-[#121212]"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                Quick Actions
              </p>
              <button
                type="button"
                onClick={() => setFabOpen(false)}
                aria-label="Close quick actions"
                className="rounded-lg p-1 text-[#64748B] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:bg-[#1A1A1A] dark:hover:text-[#F5F5F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FAB_ACTIONS.map((a) => {
                const Icon = a.icon;
                return (
                  <Link
                    key={a.href}
                    href={a.href}
                    onClick={() => setFabOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-2.5 text-xs font-semibold text-[#0F172A] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--border-hover)] hover:bg-[#EEF2F7] active:scale-[0.985] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:border-[#3F3F46] dark:hover:bg-[#222222]"
                  >
                    <span
                      className={`nz-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${a.tint}`}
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

      {/* Mobile Floating Bottom Dock with Center Accent + FAB */}
      <nav
        aria-label="Mobile Floating Dock"
        className="fixed inset-x-3 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-around rounded-2xl border border-[var(--border)] bg-white/95 px-2 py-2 shadow-[var(--shadow-elevated)] backdrop-blur-xl print:hidden dark:border-[#262626] dark:bg-[#121212]/95 md:hidden"
      >
        <Link
          href="/dashboard"
          prefetch={true}
          className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-semibold transition-colors duration-150 ${
            navActive("/dashboard")
              ? "text-[var(--accent-text)]"
              : "text-[#64748B] dark:text-[#A1A1AA]"
          }`}
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Home</span>
        </Link>

        <Link
          href="/dashboard/timetable"
          prefetch={true}
          className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-semibold transition-colors duration-150 ${
            navActive("/dashboard/timetable")
              ? "text-[var(--accent-text)]"
              : "text-[#64748B] dark:text-[#A1A1AA]"
          }`}
        >
          <CalendarClock className="h-5 w-5" />
          <span>Live Grid</span>
        </Link>

        <button
          type="button"
          onClick={() => setFabOpen((v) => !v)}
          aria-label="Quick actions"
          className="nz-accent-btn -mt-7 flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-[0_6px_16px_rgba(15,23,42,0.22)] ring-4 ring-[var(--surface-canvas)]"
        >
          <Plus
            className={`h-5 w-5 transition-transform duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              fabOpen ? "rotate-45" : ""
            }`}
          />
        </button>

        <Link
          href="/dashboard/fees"
          prefetch={true}
          className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-semibold transition-colors duration-150 ${
            navActive("/dashboard/fees")
              ? "text-[var(--accent-text)]"
              : "text-[#64748B] dark:text-[#A1A1AA]"
          }`}
        >
          <IndianRupee className="h-5 w-5" />
          <span>Fees</span>
        </Link>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-semibold text-[#64748B] transition-colors duration-150 hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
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
