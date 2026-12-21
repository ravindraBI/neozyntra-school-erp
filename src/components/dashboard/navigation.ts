import type { LucideIcon } from "lucide-react";
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  FolderOpen,
  GraduationCap,
  IdCard,
  IndianRupee,
  LayoutDashboard,
  Layers,
  ScrollText,
  Settings,
  UserPlus,
  UserRoundCog,
  Users,
  Wallet,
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
      { label: "Reports Hub", href: "/dashboard/reports", icon: BarChart3 },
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
      { label: "Daily Accounts", href: "/dashboard/accounts", icon: Wallet },
      { label: "Exams & Marks", href: "/dashboard/exams", icon: Award },
    ],
  },
  {
    id: "admin-docs",
    title: "Admin & Docs",
    defaultOpen: true,
    items: [
      { label: "TC & Certificates", href: "/dashboard/tc", icon: FileCheck2 },
      { label: "ID Card Studio", href: "/dashboard/id-cards", icon: IdCard },
      { label: "Document Vault", href: "/dashboard/documents", icon: FolderOpen },
      { label: "Audit Logs", href: "/dashboard/logs", icon: ScrollText },
      {
        label: "Bulk Data Import",
        href: "/dashboard/import",
        icon: FileSpreadsheet,
      },
      { label: "School Settings", href: "/dashboard/settings", icon: Settings },
    ],
  },
];
