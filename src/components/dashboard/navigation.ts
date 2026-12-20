import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  Layers,
  Settings,
  UserPlus,
  UserRoundCog,
  Users,
  Award,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  phaseBadge?: "Phase 2" | "Phase 3" | "Phase 4";
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const DASHBOARD_NAV_GROUPS: NavGroup[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      {
        label: "Reports Hub",
        href: "/dashboard/reports",
        icon: BarChart3,
        phaseBadge: "Phase 4",
      },
    ],
  },
  {
    title: "Academics & Records",
    items: [
      {
        label: "Admissions",
        href: "/dashboard/admissions",
        icon: UserPlus,
        phaseBadge: "Phase 2",
      },
      {
        label: "Students",
        href: "/dashboard/students",
        icon: GraduationCap,
        phaseBadge: "Phase 2",
      },
      {
        label: "Classes & Sections",
        href: "/dashboard/classes",
        icon: Layers,
        phaseBadge: "Phase 2",
      },
      {
        label: "Subjects",
        href: "/dashboard/subjects",
        icon: BookOpen,
        phaseBadge: "Phase 2",
      },
      {
        label: "Teachers & Staff",
        href: "/dashboard/teachers",
        icon: Users,
        phaseBadge: "Phase 2",
      },
    ],
  },
  {
    title: "Daily Operations",
    items: [
      {
        label: "Attendance",
        href: "/dashboard/attendance",
        icon: ClipboardCheck,
        phaseBadge: "Phase 3",
      },
      {
        label: "Timetable & Live Grid",
        href: "/dashboard/timetable",
        icon: CalendarClock,
        phaseBadge: "Phase 3",
      },
      {
        label: "Substitutes",
        href: "/dashboard/substitutes",
        icon: UserRoundCog,
        phaseBadge: "Phase 3",
      },
      {
        label: "Notices",
        href: "/dashboard/notices",
        icon: Bell,
        phaseBadge: "Phase 3",
      },
    ],
  },
  {
    title: "Finance & Exams",
    items: [
      {
        label: "Fees & Receipts",
        href: "/dashboard/fees",
        icon: IndianRupee,
        phaseBadge: "Phase 4",
      },
      {
        label: "Exams & Marks",
        href: "/dashboard/exams",
        icon: Award,
        phaseBadge: "Phase 4",
      },
    ],
  },
  {
    title: "Documents & Admin",
    items: [
      {
        label: "TC & ID Cards",
        href: "/dashboard/documents",
        icon: FileText,
        phaseBadge: "Phase 4",
      },
      {
        label: "Bulk Data Import",
        href: "/dashboard/import",
        icon: FileSpreadsheet,
      },
      {
        label: "School Settings",
        href: "/dashboard/settings",
        icon: Settings,
      },
    ],
  },
];
