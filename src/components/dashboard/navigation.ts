import type { LucideIcon } from "lucide-react";
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  FolderOpen,
  GraduationCap,
  Handshake,
  Headphones,
  Home,
  IdCard,
  IndianRupee,
  Info,
  LayoutDashboard,
  Layers,
  Package,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  UserRoundCog,
  Users,
  Wallet,
} from "lucide-react";

export type NavIconTint =
  | "emerald"
  | "indigo"
  | "blue"
  | "amber"
  | "rose"
  | "violet"
  | "teal"
  | "sky";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  tint: NavIconTint;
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
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        tint: "indigo",
      },
      {
        label: "Reports Hub",
        href: "/dashboard/reports",
        icon: BarChart3,
        tint: "violet",
      },
    ],
  },
  {
    id: "academics",
    title: "Academics",
    defaultOpen: true,
    items: [
      {
        label: "Admissions",
        href: "/dashboard/admissions",
        icon: UserPlus,
        tint: "emerald",
      },
      {
        label: "Students",
        href: "/dashboard/students",
        icon: GraduationCap,
        tint: "indigo",
      },
      {
        label: "Parents & Guardians",
        href: "/dashboard/parents",
        icon: Home,
        tint: "sky",
      },
      {
        label: "Classes & Sections",
        href: "/dashboard/classes",
        icon: Layers,
        tint: "blue",
      },
      {
        label: "Subjects",
        href: "/dashboard/subjects",
        icon: BookOpen,
        tint: "violet",
      },
      {
        label: "Teachers & Staff",
        href: "/dashboard/teachers",
        icon: Users,
        tint: "teal",
      },
      {
        label: "Student Life & Conduct",
        href: "/dashboard/student-life",
        icon: ShieldAlert,
        tint: "rose",
      },
    ],
  },
  {
    id: "daily-ops",
    title: "Daily Ops",
    defaultOpen: true,
    items: [
      {
        label: "Attendance",
        href: "/dashboard/attendance",
        icon: ClipboardCheck,
        tint: "emerald",
      },
      {
        label: "Timetable & Live Grid",
        href: "/dashboard/timetable",
        icon: CalendarClock,
        tint: "blue",
      },
      {
        label: "Substitutes",
        href: "/dashboard/substitutes",
        icon: UserRoundCog,
        tint: "amber",
      },
      {
        label: "Notices",
        href: "/dashboard/notices",
        icon: Bell,
        tint: "rose",
      },
      {
        label: "School Calendar",
        href: "/dashboard/calendar",
        icon: CalendarDays,
        tint: "sky",
      },
      {
        label: "Lesson Plans",
        href: "/dashboard/lesson-plans",
        icon: BookOpenCheck,
        tint: "teal",
      },
      {
        label: "Teaching Logbook",
        href: "/dashboard/logbook",
        icon: ClipboardList,
        tint: "indigo",
      },
      {
        label: "PTM Scheduler",
        href: "/dashboard/ptm",
        icon: Handshake,
        tint: "violet",
      },
    ],
  },
  {
    id: "finance-exams",
    title: "Finance & Exams",
    defaultOpen: true,
    items: [
      {
        label: "Fees & Receipts",
        href: "/dashboard/fees",
        icon: IndianRupee,
        tint: "emerald",
      },
      {
        label: "Daily Accounts",
        href: "/dashboard/accounts",
        icon: Wallet,
        tint: "teal",
      },
      {
        label: "Exams & Marks",
        href: "/dashboard/exams",
        icon: Award,
        tint: "violet",
      },
    ],
  },
  {
    id: "admin-docs",
    title: "Admin & Docs",
    defaultOpen: true,
    items: [
      {
        label: "TC & Certificates",
        href: "/dashboard/tc",
        icon: FileCheck2,
        tint: "amber",
      },
      {
        label: "ID Card Studio",
        href: "/dashboard/id-cards",
        icon: IdCard,
        tint: "blue",
      },
      {
        label: "Document Vault",
        href: "/dashboard/documents",
        icon: FolderOpen,
        tint: "sky",
      },
      {
        label: "Support & Helpdesk",
        href: "/dashboard/support",
        icon: Headphones,
        tint: "teal",
      },
      {
        label: "Assets & Inventory",
        href: "/dashboard/inventory",
        icon: Package,
        tint: "amber",
      },
      {
        label: "Audit Logs",
        href: "/dashboard/logs",
        icon: ScrollText,
        tint: "rose",
      },
      {
        label: "Bulk Data Import",
        href: "/dashboard/import",
        icon: FileSpreadsheet,
        tint: "emerald",
      },
      {
        label: "Staff & Roles",
        href: "/dashboard/users",
        icon: ShieldCheck,
        tint: "indigo",
      },
      {
        label: "School Settings",
        href: "/dashboard/settings",
        icon: Settings,
        tint: "violet",
      },
      {
        label: "About ERP",
        href: "/dashboard/about",
        icon: Info,
        tint: "sky",
      },
    ],
  },
];
