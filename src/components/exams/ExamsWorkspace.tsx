"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  CalendarDays,
  ClipboardEdit,
  FileText,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import type { ExamDirectoryItem, ExamsListResponse } from "@/types/exams";
import { ExamScheduleTab } from "./ExamScheduleTab";
import { ExamsStatusTab } from "./ExamsStatusTab";
import { MarksEntryTab } from "./MarksEntryTab";

export type ExamsTabKey = "exams" | "schedule" | "marks" | "reports";

const TABS: { key: ExamsTabKey; label: string; icon: typeof Award }[] = [
  { key: "exams", label: "Exams & Status", icon: Award },
  { key: "schedule", label: "Exam Schedule (Date Sheet)", icon: CalendarDays },
  { key: "marks", label: "Fast Marks Entry", icon: ClipboardEdit },
  { key: "reports", label: "Hall Tickets & Report Cards", icon: FileText },
];

interface ExamsWorkspaceProps {
  initialTab?: ExamsTabKey;
  initialExamId?: string | null;
  initialClassId?: string | null;
  initialScheduleId?: string | null;
}

export function ExamsWorkspace({
  initialTab = "exams",
  initialExamId = null,
  initialClassId = null,
  initialScheduleId = null,
}: ExamsWorkspaceProps) {
  const { activeSessionId, activeSession } = useSchoolContext();
  const [activeTab, setActiveTab] = useState<ExamsTabKey>(initialTab);
  const [visitedTabs, setVisitedTabs] = useState<Set<ExamsTabKey>>(
    () => new Set([initialTab])
  );

  const [exams, setExams] = useState<ExamDirectoryItem[]>([]);
  const [isLoadingExams, setIsLoadingExams] = useState(true);
  const [selectedExamId, setSelectedExamId] = useState<string>(
    initialExamId ?? ""
  );
  const [jumpClassId, setJumpClassId] = useState<string>(initialClassId ?? "");
  const [jumpScheduleId, setJumpScheduleId] = useState<string>(
    initialScheduleId ?? ""
  );
  const [refreshToken, setRefreshToken] = useState(0);

  const selectTab = useCallback((tab: ExamsTabKey) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const loadExams = useCallback(async () => {
    setIsLoadingExams(true);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/exams${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as ExamsListResponse;
      setExams(data.exams ?? []);
      setSelectedExamId((prev) =>
        prev && (data.exams ?? []).some((e) => e.id === prev)
          ? prev
          : data.exams?.[0]?.id ?? ""
      );
    } finally {
      setIsLoadingExams(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const handleDataChanged = useCallback(() => {
    setRefreshToken((n) => n + 1);
    void loadExams();
  }, [loadExams]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Exams &amp; Marks ERP
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage exams, subject-wise date sheets, theory &amp; practical marks,
          and CBSE/MP-Board grading for{" "}
          <span className="font-semibold text-slate-700">
            {activeSession?.name ?? "Session"}
          </span>
          .
        </p>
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

      {visitedTabs.has("exams") && (
        <div className={activeTab === "exams" ? "" : "hidden"}>
          <ExamsStatusTab
            exams={exams}
            isLoading={isLoadingExams}
            onRefresh={loadExams}
            onJumpToSchedule={(examId) => {
              setSelectedExamId(examId);
              selectTab("schedule");
            }}
            onJumpToMarks={(examId) => {
              setSelectedExamId(examId);
              selectTab("marks");
            }}
          />
        </div>
      )}

      {visitedTabs.has("schedule") && (
        <div className={activeTab === "schedule" ? "" : "hidden"}>
          <ExamScheduleTab
            exams={exams}
            selectedExamId={selectedExamId}
            onSelectExamId={setSelectedExamId}
            onEnterMarks={(examId, classId, scheduleId) => {
              setSelectedExamId(examId);
              setJumpClassId(classId);
              setJumpScheduleId(scheduleId);
              selectTab("marks");
            }}
            onScheduleChanged={handleDataChanged}
          />
        </div>
      )}

      {visitedTabs.has("marks") && (
        <div className={activeTab === "marks" ? "" : "hidden"}>
          <MarksEntryTab
            exams={exams}
            selectedExamId={selectedExamId}
            onSelectExamId={setSelectedExamId}
            initialClassId={jumpClassId}
            initialScheduleId={jumpScheduleId}
            refreshToken={refreshToken}
            onMarksSaved={handleDataChanged}
          />
        </div>
      )}

      {visitedTabs.has("reports") && (
        <div className={activeTab === "reports" ? "" : "hidden"}>
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <FileText className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              Hall Tickets &amp; Report Cards
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Admit Cards, Class Broadsheet &amp; Printable Report Cards unlock
              in Prompt #12.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
