"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import {
  Award,
  CalendarDays,
  ClipboardEdit,
  FileText,
  ScrollText,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import type { ExamsListResponse } from "@/types/exams";
import { ExamScheduleTab } from "./ExamScheduleTab";
import { ExamsStatusTab } from "./ExamsStatusTab";
import { MarksEntryTab } from "./MarksEntryTab";
import { QuestionPapersTab } from "./QuestionPapersTab";
import { ResultsReportsTab } from "./ResultsReportsTab";

export type ExamsTabKey =
  | "exams"
  | "schedule"
  | "marks"
  | "reports"
  | "papers";

const TABS: { key: ExamsTabKey; label: string; icon: typeof Award }[] = [
  { key: "exams", label: "Exams & Status", icon: Award },
  { key: "schedule", label: "Exam Schedule (Date Sheet)", icon: CalendarDays },
  { key: "marks", label: "Fast Marks Entry", icon: ClipboardEdit },
  { key: "reports", label: "Hall Tickets & Report Cards", icon: FileText },
  { key: "papers", label: "Question Papers", icon: ScrollText },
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

  const [selectedExamId, setSelectedExamId] = useState<string>(
    initialExamId ?? ""
  );
  const [jumpClassId, setJumpClassId] = useState<string>(initialClassId ?? "");
  const [jumpScheduleId, setJumpScheduleId] = useState<string>(
    initialScheduleId ?? ""
  );
  const [refreshToken, setRefreshToken] = useState(0);

  const examsKey = `/api/school/exams${
    activeSessionId ? `?sessionId=${encodeURIComponent(activeSessionId)}` : ""
  }`;
  const {
    data: examsData,
    isLoading: swrLoadingExams,
    mutate: mutateExams,
  } = useSWR<ExamsListResponse>(examsKey, { keepPreviousData: true });

  const exams = useMemo(() => examsData?.exams ?? [], [examsData?.exams]);
  const isLoadingExams = swrLoadingExams && !examsData;

  useEffect(() => {
    if (exams.length === 0) return;
    setSelectedExamId((prev) =>
      prev && exams.some((e) => e.id === prev) ? prev : exams[0].id
    );
  }, [exams]);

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
    await mutateExams();
  }, [mutateExams]);

  const handleDataChanged = useCallback(() => {
    setRefreshToken((n) => n + 1);
    void mutateExams();
  }, [mutateExams]);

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
                  ? "nz-accent-btn shadow-xs"
                  : "bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:bg-[#1A1A1A] dark:text-zinc-200 dark:ring-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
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
          <ResultsReportsTab
            exams={exams}
            selectedExamId={selectedExamId}
            onSelectExamId={setSelectedExamId}
            refreshToken={refreshToken}
          />
        </div>
      )}

      {visitedTabs.has("papers") && (
        <div className={activeTab === "papers" ? "" : "hidden"}>
          <QuestionPapersTab />
        </div>
      )}
    </div>
  );
}
