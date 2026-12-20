"use client";

import { useCallback, useState } from "react";
import { CalendarClock, Clock, Users } from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { BellScheduleTab } from "./BellScheduleTab";
import { MasterMatrixTab } from "./MasterMatrixTab";
import { TeacherWorkloadTab } from "./TeacherWorkloadTab";

export type TimetableTabKey = "schedule" | "matrix" | "workload";

const TABS: { key: TimetableTabKey; label: string; icon: typeof Clock }[] = [
  { key: "schedule", label: "Bell Schedule (Periods)", icon: Clock },
  { key: "matrix", label: "Master Timetable Matrix", icon: CalendarClock },
  { key: "workload", label: "Teacher Workload", icon: Users },
];

interface TimetableWorkspaceProps {
  initialTab?: TimetableTabKey;
}

export function TimetableWorkspace({
  initialTab = "matrix",
}: TimetableWorkspaceProps) {
  const { activeSession } = useSchoolContext();
  const [activeTab, setActiveTab] = useState<TimetableTabKey>(initialTab);
  const [visitedTabs, setVisitedTabs] = useState<Set<TimetableTabKey>>(
    () => new Set([initialTab])
  );
  const [refreshToken, setRefreshToken] = useState(0);

  const selectTab = useCallback((tab: TimetableTabKey) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const bumpRefresh = useCallback(() => {
    setRefreshToken((n) => n + 1);
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Timetable &amp; Bell Schedule
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage daily bell timings, clash-free weekly class matrix, and teacher
          workload for{" "}
          <span className="font-semibold text-slate-700">
            {activeSession?.name ?? "Session"}
          </span>
          .
        </p>
      </div>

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

      {visitedTabs.has("schedule") && (
        <div className={activeTab === "schedule" ? "" : "hidden"}>
          <BellScheduleTab onPeriodsChanged={bumpRefresh} />
        </div>
      )}

      {visitedTabs.has("matrix") && (
        <div className={activeTab === "matrix" ? "" : "hidden"}>
          <MasterMatrixTab
            refreshToken={refreshToken}
            onDataChanged={bumpRefresh}
          />
        </div>
      )}

      {visitedTabs.has("workload") && (
        <div className={activeTab === "workload" ? "" : "hidden"}>
          <TeacherWorkloadTab refreshToken={refreshToken} />
        </div>
      )}
    </div>
  );
}
