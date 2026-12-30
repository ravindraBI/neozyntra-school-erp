"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  Bell,
  BookOpenCheck,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  Handshake,
  Headphones,
  Home,
  IndianRupee,
  Info,
  LayoutDashboard,
  Loader2,
  Package,
  Receipt,
  Search,
  Settings,
  ShieldAlert,
  UserPlus,
  UserRoundCog,
  Users,
  X,
} from "lucide-react";
import { formatINR } from "@/lib/fees/calc";
import { toTitleCase } from "@/lib/format/text";
import { useSchoolContext } from "./SchoolContextProvider";

interface SearchResults {
  students: {
    id: string;
    full_name: string;
    admission_no: string;
    phone: string;
    father_name: string;
    status: string;
  }[];
  teachers: {
    id: string;
    full_name: string;
    emp_code: string | null;
    phone: string | null;
    designation: string | null;
  }[];
  receipts: {
    id: string;
    receipt_no: string;
    total_amount: number;
    payment_date: string;
    payment_mode: string;
    status: string;
  }[];
}

interface PaletteAction {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  href: string;
  icon: typeof Search;
  iconColor: string;
}

const SHORTCUT_ITEMS: PaletteAction[] = [
  {
    id: "nav-dashboard",
    group: "Quick Navigation",
    title: "Dashboard Overview",
    subtitle: "KPIs, analytics & live period grid",
    href: "/dashboard",
    icon: LayoutDashboard,
    iconColor: "text-indigo-600 bg-indigo-50",
  },
  {
    id: "nav-fees",
    group: "Quick Navigation",
    title: "Go to Fees & Receipts",
    subtitle: "Collect fee, ledger, defaulters & receipts",
    href: "/dashboard/fees",
    icon: IndianRupee,
    iconColor: "text-emerald-600 bg-emerald-50",
  },
  {
    id: "nav-attendance",
    group: "Quick Navigation",
    title: "Mark Attendance",
    subtitle: "Daily roll call, staff & monthly register",
    href: "/dashboard/attendance",
    icon: ClipboardCheck,
    iconColor: "text-sky-600 bg-sky-50",
  },
  {
    id: "nav-exams",
    group: "Quick Navigation",
    title: "Exams & Marks",
    subtitle: "Date sheet, marks entry, report cards",
    href: "/dashboard/exams",
    icon: Award,
    iconColor: "text-amber-600 bg-amber-50",
  },
  {
    id: "nav-timetable",
    group: "Quick Navigation",
    title: "Timetable & Live Grid",
    subtitle: "Bell schedule & clash-free matrix",
    href: "/dashboard/timetable",
    icon: CalendarClock,
    iconColor: "text-violet-600 bg-violet-50",
  },
  {
    id: "nav-substitutes",
    group: "Quick Navigation",
    title: "Substitutes Allocator",
    subtitle: "Assign proxies for absent teachers",
    href: "/dashboard/substitutes",
    icon: UserRoundCog,
    iconColor: "text-rose-600 bg-rose-50",
  },
  {
    id: "nav-admission",
    group: "Quick Navigation",
    title: "New Admission",
    subtitle: "Enroll student with family linking",
    href: "/dashboard/admissions",
    icon: UserPlus,
    iconColor: "text-indigo-600 bg-indigo-50",
  },
  {
    id: "nav-parents",
    group: "Quick Navigation",
    title: "Parents & Guardians",
    subtitle: "Household directory, siblings & dues",
    href: "/dashboard/parents",
    icon: Home,
    iconColor: "text-indigo-600 bg-indigo-50",
  },
  {
    id: "nav-notices",
    group: "Quick Navigation",
    title: "Notices & Circulars",
    subtitle: "Pinned announcements & WhatsApp text",
    href: "/dashboard/notices",
    icon: Bell,
    iconColor: "text-amber-600 bg-amber-50",
  },
  {
    id: "nav-calendar",
    group: "Quick Navigation",
    title: "School Calendar",
    subtitle: "Holidays, events & auto-synced exams",
    href: "/dashboard/calendar",
    icon: CalendarDays,
    iconColor: "text-violet-600 bg-violet-50",
  },
  {
    id: "nav-lesson-plans",
    group: "Quick Navigation",
    title: "Lesson Plans",
    subtitle: "Daily & weekly syllabus planning",
    href: "/dashboard/lesson-plans",
    icon: BookOpenCheck,
    iconColor: "text-sky-600 bg-sky-50",
  },
  {
    id: "nav-logbook",
    group: "Quick Navigation",
    title: "Teaching Logbook (CW/HW)",
    subtitle: "Daily topics, homework & compliance",
    href: "/dashboard/logbook",
    icon: ClipboardList,
    iconColor: "text-emerald-600 bg-emerald-50",
  },
  {
    id: "nav-ptm",
    group: "Quick Navigation",
    title: "PTM Scheduler",
    subtitle: "Meeting slots, check-in & WhatsApp pass",
    href: "/dashboard/ptm",
    icon: Handshake,
    iconColor: "text-rose-600 bg-rose-50",
  },
  {
    id: "nav-student-life",
    group: "Quick Navigation",
    title: "Student Life & Conduct",
    subtitle: "Discipline, conduct & activities",
    href: "/dashboard/student-life",
    icon: ShieldAlert,
    iconColor: "text-amber-600 bg-amber-50",
  },
  {
    id: "nav-support",
    group: "Quick Navigation",
    title: "Support & Helpdesk",
    subtitle: "Complaints box & IT/maintenance tickets",
    href: "/dashboard/support",
    icon: Headphones,
    iconColor: "text-indigo-600 bg-indigo-50",
  },
  {
    id: "nav-inventory",
    group: "Quick Navigation",
    title: "Assets & Inventory",
    subtitle: "School assets, maintenance & stock ledger",
    href: "/dashboard/inventory",
    icon: Package,
    iconColor: "text-emerald-600 bg-emerald-50",
  },
  {
    id: "nav-settings",
    group: "Quick Navigation",
    title: "School Settings",
    subtitle: "Branding, theme, rules & password",
    href: "/dashboard/settings",
    icon: Settings,
    iconColor: "text-slate-600 bg-slate-100",
  },
  {
    id: "nav-about",
    group: "Quick Navigation",
    title: "About ERP & System Info",
    subtitle: "Version, license quota & tech support",
    href: "/dashboard/about",
    icon: Info,
    iconColor: "text-indigo-600 bg-indigo-50",
  },
];

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const { profile } = useSchoolContext();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>({
    students: [],
    teachers: [],
    receipts: [],
  });
  const [isSearching, setIsSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults({ students: [], teachers: [], receipts: [] });
      setActiveIndex(0);
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults({ students: [], teachers: [], receipts: [] });
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/school/search?q=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as SearchResults;
        if (!cancelled) {
          setResults(json);
          setActiveIndex(0);
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const trimmed = query.trim().toLowerCase();
    const list: PaletteAction[] = [];

    for (const s of results.students) {
      list.push({
        id: `stu-${s.id}`,
        group: "Students",
        title: toTitleCase(s.full_name) || s.full_name,
        subtitle: `${s.admission_no} · ${toTitleCase(s.father_name)} · ${s.phone}`,
        href: `/dashboard/students?search=${encodeURIComponent(s.admission_no)}`,
        icon: GraduationCap,
        iconColor: "text-indigo-600 bg-indigo-50",
      });
    }

    for (const t of results.teachers) {
      list.push({
        id: `tch-${t.id}`,
        group: "Teachers & Staff",
        title: toTitleCase(t.full_name) || t.full_name,
        subtitle: `${t.emp_code || "Staff"} · ${t.designation || "Faculty"}${
          t.phone ? ` · ${t.phone}` : ""
        }`,
        href: `/dashboard/teachers`,
        icon: Users,
        iconColor: "text-sky-600 bg-sky-50",
      });
    }

    if (profile.role !== "teacher") {
      for (const r of results.receipts) {
        list.push({
          id: `rec-${r.id}`,
          group: "Fee Receipts",
          title: r.receipt_no,
          subtitle: `${formatINR(r.total_amount)} · ${r.payment_mode.toUpperCase()} · ${r.payment_date}`,
          href: `/dashboard/fees/receipt/${encodeURIComponent(r.id)}`,
          icon: Receipt,
          iconColor: "text-emerald-600 bg-emerald-50",
        });
      }
    }

    const filteredShortcuts = trimmed
      ? SHORTCUT_ITEMS.filter(
          (item) =>
            item.title.toLowerCase().includes(trimmed) ||
            item.subtitle.toLowerCase().includes(trimmed)
        )
      : SHORTCUT_ITEMS;

    return [...list, ...filteredShortcuts];
  }, [results, query, profile.role]);

  function navigateTo(href: string) {
    onClose();
    router.push(href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        actions.length > 0 ? (prev + 1) % actions.length : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        actions.length > 0 ? (prev - 1 + actions.length) % actions.length : 0
      );
    } else if (e.key === "Enter" && actions[activeIndex]) {
      e.preventDefault();
      navigateTo(actions[activeIndex].href);
    }
  }

  if (!open) return null;

  const grouped = new Map<string, { item: PaletteAction; flatIndex: number }[]>();
  actions.forEach((item, flatIndex) => {
    const arr = grouped.get(item.group) ?? [];
    arr.push({ item, flatIndex });
    grouped.set(item.group, arr);
  });

  return (
    <div
      className="animate-ui-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-[2px] print:hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command Search Palette"
    >
      <div
        className="animate-ui-modal w-full max-w-xl overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-[var(--shadow-elevated)] dark:border-[#262626] dark:bg-[#121212]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-[#E4E4E7] px-4 py-3.5 dark:border-[#262626]">
          {isSearching ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#666666] dark:text-[#A1A1AA]" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-[#737373] dark:text-[#71717A]" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              profile.role === "teacher"
                ? "Search students, teachers, or jump to a page..."
                : "Search students, teachers, receipts, or jump to a page..."
            }
            className="flex-1 bg-transparent text-sm text-[#171717] placeholder:text-[#737373] focus:outline-none dark:text-[#F5F5F5] dark:placeholder:text-[#71717A]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-lg p-1 text-[#737373] transition-colors duration-150 hover:bg-[#F3F4F6] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:bg-[#1A1A1A] dark:hover:text-[#F5F5F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="sidebar-scroll max-h-[55vh] overflow-y-auto p-2">
          {actions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#737373] dark:text-[#A1A1AA]">
              No matches found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            Array.from(grouped.entries()).map(([group, entries]) => (
              <div key={group} className="mb-2 last:mb-0">
                <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#737373] dark:text-[#71717A]">
                  {group}
                </p>
                {entries.map(({ item, flatIndex }) => {
                  const Icon = item.icon;
                  const active = flatIndex === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => navigateTo(item.href)}
                      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-[120ms] ${
                        active
                          ? "bg-[#F3F4F6] text-[#171717] dark:bg-[#1A1A1A] dark:text-[#F5F5F5]"
                          : "hover:bg-[#FAFAFA] dark:hover:bg-[#161616]"
                      }`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] text-[#171717] dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                          {item.title}
                        </span>
                        <span className="block truncate text-xs tabular-nums text-[#666666] dark:text-[#A1A1AA]">
                          {item.subtitle}
                        </span>
                      </span>
                      <ArrowRight
                        className={`h-3.5 w-3.5 shrink-0 transition-colors duration-[120ms] ${
                          active
                            ? "text-[#171717] dark:text-[#F5F5F5]"
                            : "text-[#D4D4D8] dark:text-[#3F3F46]"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hints */}
        <div className="flex items-center justify-between border-t border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2 text-[11px] text-[#666666] dark:border-[#262626] dark:bg-[#161616] dark:text-[#A1A1AA]">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-[#E4E4E7] bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-[#3F3F46] dark:bg-[#121212]">
                ↑↓
              </kbd>{" "}
              Navigate
            </span>
            <span>
              <kbd className="rounded border border-[#E4E4E7] bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-[#3F3F46] dark:bg-[#121212]">
                ↵
              </kbd>{" "}
              Open
            </span>
          </div>
          <span>
            <kbd className="rounded border border-[#E4E4E7] bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-[#3F3F46] dark:bg-[#121212]">
              Esc
            </kbd>{" "}
            Close
          </span>
        </div>
      </div>
    </div>
  );
}
