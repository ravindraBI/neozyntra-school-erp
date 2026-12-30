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
  },
  {
    label: "Mark Attendance",
    href: "/dashboard/attendance",
    icon: ClipboardCheck,
  },
  {
    label: "New Admission",
    href: "/dashboard/admissions",
    icon: UserPlus,
  },
  {
    label: "Assign Proxy",
    href: "/dashboard/substitutes",
    icon: UserRoundCog,
  },
  {
    label: "Post Notice",
    href: "/dashboard/notices",
    icon: Bell,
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
    <div className="flex min-h-screen bg-[#F7F7F7] text-[#171717] transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-[#0A0A0A] dark:text-[#F5F5F5] lg:h-screen lg:overflow-hidden print:block print:h-auto print:overflow-visible">
      {/* Desktop Fixed-Height Sidebar */}
      <aside className="hidden lg:flex lg:h-full lg:w-64 lg:shrink-0 lg:flex-col print:hidden">
        <Sidebar />
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="animate-ui-backdrop fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] print:hidden lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Sidebar Drawer */}
      <aside
        aria-label="Mobile Navigation"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transform shadow-[var(--shadow-elevated)] transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] print:hidden lg:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[#666666] transition-colors duration-150 hover:border-[#E4E4E7] hover:bg-[#F3F4F6] hover:text-[#171717] active:scale-[0.985] dark:text-[#A1A1AA] dark:hover:border-[#262626] dark:hover:bg-[#1A1A1A] dark:hover:text-[#F5F5F5]"
        >
          <X className="h-4 w-4" />
        </button>
        <Sidebar onNavigate={() => setDrawerOpen(false)} />
      </aside>

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-hidden print:block print:h-auto print:overflow-visible">
        <Topbar
          onOpenMobileMenu={() => setDrawerOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />

        {announcementBanner && (
          <PlatformAnnouncementBanner message={announcementBanner} />
        )}

        <main
          className={`sidebar-scroll flex-1 px-4 py-5 pb-28 sm:px-6 md:pb-8 lg:px-7 print:overflow-visible print:p-0 ${
            lockViewport
              ? "lg:flex lg:min-h-0 lg:flex-col lg:overflow-hidden lg:py-4"
              : "lg:overflow-y-auto"
          }`}
        >
          <div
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
          className="animate-ui-backdrop fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-3 pb-24 backdrop-blur-[2px] print:hidden md:hidden"
          onClick={() => setFabOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-ui-modal w-full max-w-md rounded-2xl border border-[#E4E4E7] bg-white p-4 shadow-[var(--shadow-elevated)] dark:border-[#262626] dark:bg-[#121212]"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                Quick Actions
              </p>
              <button
                type="button"
                onClick={() => setFabOpen(false)}
                aria-label="Close quick actions"
                className="rounded-lg p-1 text-[#737373] transition-colors duration-150 hover:bg-[#F3F4F6] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:bg-[#1A1A1A] dark:hover:text-[#F5F5F5]"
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
                    className="flex items-center gap-2.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-2.5 text-xs font-semibold text-[#171717] transition-[background-color,border-color,transform] duration-150 hover:border-[#D4D4D8] hover:bg-[#F3F4F6] active:scale-[0.985] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] dark:hover:border-[#3F3F46] dark:hover:bg-[#222222]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#171717] dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5]">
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

      {/* Mobile Floating Bottom Dock with Center + FAB */}
      <nav
        aria-label="Mobile Floating Dock"
        className="fixed inset-x-3 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-around rounded-2xl border border-[#E4E4E7] bg-white/95 px-2 py-2 shadow-[var(--shadow-elevated)] backdrop-blur-xl print:hidden dark:border-[#262626] dark:bg-[#121212]/95 md:hidden"
      >
        <Link
          href="/dashboard"
          prefetch={true}
          className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-semibold transition-colors duration-150 ${
            navActive("/dashboard")
              ? "text-[#171717] dark:text-[#F5F5F5]"
              : "text-[#737373] dark:text-[#A1A1AA]"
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
              ? "text-[#171717] dark:text-[#F5F5F5]"
              : "text-[#737373] dark:text-[#A1A1AA]"
          }`}
        >
          <CalendarClock className="h-5 w-5" />
          <span>Live Grid</span>
        </Link>

        {/* Elevated Center Monochrome + FAB */}
        <button
          type="button"
          onClick={() => setFabOpen((v) => !v)}
          aria-label="Quick actions"
          className="-mt-7 flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#171717] text-white shadow-[0_4px_12px_rgba(0,0,0,0.18)] ring-4 ring-[#F7F7F7] transition-[background-color,transform] duration-150 hover:bg-[#262626] active:scale-[0.985] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:ring-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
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
              ? "text-[#171717] dark:text-[#F5F5F5]"
              : "text-[#737373] dark:text-[#A1A1AA]"
          }`}
        >
          <IndianRupee className="h-5 w-5" />
          <span>Fees</span>
        </Link>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-semibold text-[#737373] transition-colors duration-150 hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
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
