"use client";

import { useCallback, useState } from "react";
import {
  CalendarRange,
  ClipboardCheck,
  Lock,
  UserCheck,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import type { AttendanceSummaryResponse } from "@/types/attendance";
import { MonthlyRegisterTab } from "./MonthlyRegisterTab";
import { StaffAttendanceTab } from "./StaffAttendanceTab";
import { StudentAttendanceTab } from "./StudentAttendanceTab";

export type AttendanceTabKey = "students" | "staff" | "register";

const TABS: { key: AttendanceTabKey; label: string; icon: typeof ClipboardCheck }[] = [
  { key: "students", label: "Mark Student Attendance", icon: ClipboardCheck },
  { key: "staff", label: "Teachers & Staff Attendance", icon: UserCheck },
  { key: "register", label: "Monthly Register", icon: CalendarRange },
];

interface AttendanceWorkspaceProps {
  initialTab?: AttendanceTabKey;
  initialClassId?: string | null;
  initialDate?: string | null;
}

export function AttendanceWorkspace({
  initialTab = "students",
  initialClassId = null,
  initialDate = null,
}: AttendanceWorkspaceProps) {
  const { activeSession, profile } = useSchoolContext();
  const canAccess =
    profile.role === "school_admin" ||
    profile.role === "teacher" ||
    profile.role === "staff";

  const [activeTab, setActiveTab] = useState<AttendanceTabKey>(initialTab);
  // Lazily mount tabs on first visit and cache in DOM so tab switching is instant.
  const [visitedTabs, setVisitedTabs] = useState<Set<AttendanceTabKey>>(
    () => new Set([initialTab])
  );
  const [headerSummary, setHeaderSummary] =
    useState<AttendanceSummaryResponse | null>(null);

  const selectTab = useCallback((tab: AttendanceTabKey) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const handleSummaryUpdated = useCallback(
    (summary: AttendanceSummaryResponse) => {
      setHeaderSummary(summary);
    },
    []
  );

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <h1 className="text-base font-semibold">Access Restricted</h1>
            <p className="mt-1 text-sm text-amber-800">
              Attendance is available to School Admin, Teacher, and Staff
              accounts.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Attendance Hub
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Fast daily roll call, WhatsApp absentee tracker, staff attendance,
            and monthly register for{" "}
            <span className="font-semibold text-slate-700">
              {activeSession?.name ?? "Session"}
            </span>
            .
          </p>
        </div>

        {headerSummary && (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs shadow-xs">
            <span className="text-slate-500">
              Classes:{" "}
              <strong className="font-mono text-slate-900">
                {headerSummary.totals.classesMarked}/
                {headerSummary.totals.totalClasses}
              </strong>
            </span>
            <span className="h-4 w-px bg-slate-200" />
            <span className="text-slate-500">
              Present:{" "}
              <strong className="font-mono text-emerald-700">
                {headerSummary.totals.presentCount}
              </strong>
            </span>
            <span className="h-4 w-px bg-slate-200" />
            <span className="text-slate-500">
              Absent:{" "}
              <strong className="font-mono text-rose-700">
                {headerSummary.totals.absentCount}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => selectTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                active
                  ? "bg-[#0F172A] text-white shadow-xs"
                  : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {visitedTabs.has("students") && (
        <div className={activeTab === "students" ? "" : "hidden"}>
          <StudentAttendanceTab
            initialClassId={initialClassId}
            initialDate={initialDate}
            onSummaryUpdated={handleSummaryUpdated}
          />
        </div>
      )}

      {visitedTabs.has("staff") && (
        <div className={activeTab === "staff" ? "" : "hidden"}>
          <StaffAttendanceTab />
        </div>
      )}

      {visitedTabs.has("register") && (
        <div className={activeTab === "register" ? "" : "hidden"}>
          <MonthlyRegisterTab />
        </div>
      )}
    </div>
  );
}
