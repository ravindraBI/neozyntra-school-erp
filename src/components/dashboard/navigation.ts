import type { LucideIcon } from "lucide-react";
import {
  Award,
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
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  comingSoon?: boolean;
}

export interface NavGroup {
  id: string;
  title: string;
  defaultOpen: boolean;
  items: NavItem[];
}

export const DASHBOARD_NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    title: "Overview",
    defaultOpen: true,
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      {
        label: "Reports Hub",
        href: "/dashboard/reports",
        icon: BarChart3,
        comingSoon: true,
      },
    ],
  },
  {
    id: "academics",
    title: "Academics",
    defaultOpen: true,
    items: [
      { label: "Admissions", href: "/dashboard/admissions", icon: UserPlus },
      { label: "Students", href: "/dashboard/students", icon: GraduationCap },
      { label: "Classes & Sections", href: "/dashboard/classes", icon: Layers },
      { label: "Subjects", href: "/dashboard/subjects", icon: BookOpen },
      { label: "Teachers & Staff", href: "/dashboard/teachers", icon: Users },
    ],
  },
  {
    id: "daily-ops",
    title: "Daily Ops",
    defaultOpen: true,
    items: [
      { label: "Attendance", href: "/dashboard/attendance", icon: ClipboardCheck },
      {
        label: "Timetable & Live Grid",
        href: "/dashboard/timetable",
        icon: CalendarClock,
      },
      { label: "Substitutes", href: "/dashboard/substitutes", icon: UserRoundCog },
      {
        label: "Notices",
        href: "/dashboard/notices",
        icon: Bell,
        comingSoon: true,
      },
    ],
  },
  {
    id: "finance-exams",
    title: "Finance & Exams",
    defaultOpen: true,
    items: [
      { label: "Fees & Receipts", href: "/dashboard/fees", icon: IndianRupee },
      { label: "Exams & Marks", href: "/dashboard/exams", icon: Award },
    ],
  },
  {
    id: "admin-docs",
    title: "Admin & Docs",
    defaultOpen: true,
    items: [
      {
        label: "TC & ID Cards",
        href: "/dashboard/documents",
        icon: FileText,
        comingSoon: true,
      },
      {
        label: "Bulk Data Import",
        href: "/dashboard/import",
        icon: FileSpreadsheet,
      },
      { label: "School Settings", href: "/dashboard/settings", icon: Settings },
    ],
  },
];
