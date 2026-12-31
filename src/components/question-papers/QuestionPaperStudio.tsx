"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  CheckCircle2,
  Copy,
  FileText,
  FileUp,
  ImagePlus,
  Loader2,
  Plus,
  Printer,
  Save,
  ScanText,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import { toTitleCase } from "@/lib/format/text";
import {
  DEFAULT_INSTRUCTIONS_EN,
  DEFAULT_INSTRUCTIONS_HI,
  DEVANAGARI_FONT_STACK,
  DURATION_PRESETS,
  EXAM_NAME_PRESETS,
  QUESTION_TYPES,
  SECTION_PRESETS,
  computePaperAssignedMarks,
  computeSectionMarks,
  formatDurationLabel,
  formatMarksValue,
  generateLocalId,
  type QuestionPaperLayoutMode,
  type QuestionPaperListItem,
  type QuestionPaperQuestion,
  type QuestionPaperSection,
  type QuestionPaperStatus,
  type QuestionPapersListResponse,
  type QuestionType,
} from "@/types/question-papers";

interface BuilderDraft {
  id: string | null;
  title: string;
  exam_name: string;
  class_id: string;
  subject_id: string;
  exam_date: string;
  duration_minutes: number;
  max_marks: number;
  instructions: string;
  layout_mode: QuestionPaperLayoutMode;
  status: QuestionPaperStatus;
  sections: QuestionPaperSection[];
}

function createEmptyQuestion(
  type: QuestionType = "mcq",
  marks = 1
): QuestionPaperQuestion {
  return {
    id: generateLocalId("q"),
    type,
    text: "",
    marks,
    ...(type === "mcq" ? { options: ["", "", "", ""] } : {}),
  };
}

function createDefaultDraft(
  defaultClassId = "",
  defaultSubjectId = ""
): BuilderDraft {
  return {
    id: null,
    title: "",
    exam_name: "Unit Test",
    class_id: defaultClassId,
    subject_id: defaultSubjectId,
    exam_date: "",
    duration_minutes: 180,
    max_marks: 80,
    instructions: DEFAULT_INSTRUCTIONS_EN,
    layout_mode: "single",
    status: "draft",
    sections: [
      {
        id: generateLocalId("sec"),
        title: SECTION_PRESETS[0].title,
        instructions: SECTION_PRESETS[0].instructions,
        questions: [createEmptyQuestion("mcq", 1)],
      },
    ],
  };
}

function paperToDraft(p: QuestionPaperListItem): BuilderDraft {
  return {
    id: p.id,
    title: p.title,
    exam_name: p.exam_name,
    class_id: p.class_id ?? "",
    subject_id: p.subject_id ?? "",
    exam_date: p.exam_date ?? "",
    duration_minutes: p.duration_minutes || 180,
    max_marks: Number(p.max_marks) || 80,
    instructions: p.instructions ?? "",
    layout_mode: p.layout_mode === "two_up" ? "two_up" : "single",
    status: p.status === "ready" ? "ready" : "draft",
    sections: Array.isArray(p.sections)
      ? p.sections.map((s) => ({
          id: s.id || generateLocalId("sec"),
          title: s.title || "Section",
          ...(s.instructions ? { instructions: s.instructions } : {}),
          questions: Array.isArray(s.questions)
            ? s.questions.map((q) => ({
                ...q,
                id: q.id || generateLocalId("q"),
                marks: Number(q.marks) || 0,
                ...(q.type === "mcq"
                  ? {
                      options: (Array.isArray(q.options) && q.options.length === 4
                        ? [...q.options]
                        : ["", "", "", ""]) as [string, string, string, string],
                    }
                  : {}),
              }))
            : [],
        }))
      : [],
  };
}

function guessDefaultTypeForTitle(title: string): {
  type: QuestionType;
  marks: number;
} {
  const lower = title.toLowerCase();
  if (lower.includes("mcq") || lower.includes("multiple choice") || lower.includes("बहुविकल्पी")) {
    return { type: "mcq", marks: 1 };
  }
  if (lower.includes("fill") || lower.includes("blank") || lower.includes("रिक्त")) {
    return { type: "fill_blank", marks: 1 };
  }
  if (lower.includes("true") || lower.includes("false") || lower.includes("सत्य")) {
    return { type: "true_false", marks: 1 };
  }
  if (lower.includes("long") || lower.includes("दीर्घ")) {
    return { type: "long", marks: 5 };
  }
  return { type: "short", marks: 3 };
}

interface QuestionPaperStudioProps {
  mode: "teacher" | "admin";
  initialEditId?: string | null;
}

export function QuestionPaperStudio({
  mode,
  initialEditId = null,
}: QuestionPaperStudioProps) {
  const [view, setView] = useState<"list" | "builder">("list");
  const [search, setSearch] = useState("");
  const [filterClassId, setFilterClassId] = useState("");
  const [filterSubjectId, setFilterSubjectId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const [draft, setDraft] = useState<BuilderDraft>(() => createDefaultDraft());
  const [examPreset, setExamPreset] = useState<string>("Unit Test");
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStatusText, setScanStatusText] = useState<string | null>(null);
  const [scanMode, setScanMode] = useState<"replace" | "append">("replace");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loadedInitialEdit, setLoadedInitialEdit] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const photosInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const listUrl = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set("includeMeta", "1");
    if (filterClassId) sp.set("classId", filterClassId);
    if (filterSubjectId) sp.set("subjectId", filterSubjectId);
    if (filterStatus) sp.set("status", filterStatus);
    if (search.trim()) sp.set("search", search.trim());
    return `/api/school/question-papers?${sp.toString()}`;
  }, [filterClassId, filterSubjectId, filterStatus, search]);

  const { data, error: loadErr, isLoading, mutate } =
    useSWR<QuestionPapersListResponse>(listUrl, { keepPreviousData: true });

  const papers = useMemo(() => data?.papers ?? [], [data?.papers]);
  const classes = useMemo(() => data?.meta?.classes ?? [], [data?.meta?.classes]);
  const subjects = useMemo(() => data?.meta?.subjects ?? [], [data?.meta?.subjects]);
  const canCreate = data?.meta?.canCreate ?? true;
  const fromParam = mode === "teacher" ? "teacher" : "admin";

  // Open editor directly if `?edit=<id>` passed
  useEffect(() => {
    if (!initialEditId || loadedInitialEdit || papers.length === 0) return;
    const found = papers.find((p) => p.id === initialEditId);
    setLoadedInitialEdit(true);
    if (found && found.can_edit) {
      const next = paperToDraft(found);
      setDraft(next);
      setExamPreset(
        (EXAM_NAME_PRESETS as readonly string[]).includes(next.exam_name)
          ? next.exam_name
          : "Custom"
      );
      setView("builder");
    }
  }, [initialEditId, loadedInitialEdit, papers]);

  const assignedMarks = useMemo(
    () => computePaperAssignedMarks(draft.sections),
    [draft.sections]
  );
  const marksDiff = Math.round((assignedMarks - draft.max_marks) * 100) / 100;
  const marksMatched = Math.abs(marksDiff) < 0.001 && draft.max_marks > 0;

  function openNewPaper(autoScrollScan = false) {
    setError(null);
    setToast(null);
    const next = createDefaultDraft(classes[0]?.id ?? "", subjects[0]?.id ?? "");
    setDraft(next);
    setExamPreset("Unit Test");
    setScanMode("replace");
    setDirty(false);
    setView("builder");
    if (autoScrollScan) {
      window.setTimeout(() => {
        document
          .getElementById("ai-paper-scanner-card")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    }
  }

  async function handleAiExtractFiles(fileList: FileList | null, kind: "pdf" | "images") {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setToast(null);

    const files = Array.from(fileList);
    if (kind === "pdf" && files.length > 1) {
      setError("Please select only 1 PDF file at a time (up to 10MB).");
      return;
    }
    if (kind === "images" && files.length > 4) {
      setError("Please select up to 4 question paper photos at a time.");
      return;
    }
    for (const f of files) {
      if (f.size > 10 * 1024 * 1024) {
        setError(`"${f.name}" exceeds the 10MB file size limit.`);
        return;
      }
    }

    setScanning(true);
    setScanStatusText(
      kind === "pdf"
        ? `Reading PDF "${files[0].name}" with Gemini Vision AI...`
        : `Scanning ${files.length} photo${files.length > 1 ? "s" : ""} (Hindi/English OCR)...`
    );

    try {
      const fd = new FormData();
      files.forEach((f, idx) => fd.append(`file_${idx}`, f));

      const res = await fetch("/api/school/question-papers/extract", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        extracted?: {
          title?: string;
          exam_name?: string;
          duration_minutes?: number;
          max_marks?: number;
          instructions?: string;
          sections?: QuestionPaperSection[];
          question_count?: number;
          extracted_total_marks?: number;
        };
        error?: string;
      };

      if (!res.ok || !json.extracted) {
        setError(json.error || "Failed to extract questions from the uploaded file.");
        return;
      }

      const ext = json.extracted;
      const incomingSections: QuestionPaperSection[] = (ext.sections ?? []).map(
        (s, si) => ({
          id: s.id || generateLocalId(`ai_s${si}`),
          title: s.title || `Section ${String.fromCharCode(65 + (si % 26))}`,
          ...(s.instructions ? { instructions: s.instructions } : {}),
          questions: (s.questions ?? []).map((q) => ({
            ...q,
            id: q.id || generateLocalId("ai_q"),
            marks: Number(q.marks) || 0,
            ...(q.type === "mcq"
              ? {
                  options: (Array.isArray(q.options) && q.options.length === 4
                    ? [...q.options]
                    : ["", "", "", ""]) as [string, string, string, string],
                }
              : {}),
          })),
        })
      );

      setDraft((prev) => {
        const isDefaultEmpty =
          prev.sections.length === 1 &&
          prev.sections[0].questions.length === 1 &&
          !prev.sections[0].questions[0].text.trim();
        const shouldReplace = scanMode === "replace" || isDefaultEmpty;
        const nextExamName =
          shouldReplace && ext.exam_name ? ext.exam_name : prev.exam_name;

        return {
          ...prev,
          title:
            (shouldReplace || !prev.title.trim()) && ext.title
              ? ext.title
              : prev.title,
          exam_name: nextExamName,
          duration_minutes:
            shouldReplace && ext.duration_minutes
              ? ext.duration_minutes
              : prev.duration_minutes,
          max_marks:
            shouldReplace && ext.max_marks ? ext.max_marks : prev.max_marks,
          instructions:
            (shouldReplace || !prev.instructions.trim()) && ext.instructions
              ? ext.instructions
              : prev.instructions,
          sections: shouldReplace
            ? incomingSections
            : [...prev.sections, ...incomingSections],
        };
      });

      if (ext.exam_name && scanMode === "replace") {
        setExamPreset(
          (EXAM_NAME_PRESETS as readonly string[]).includes(ext.exam_name)
            ? ext.exam_name
            : "Custom"
        );
      }

      setDirty(true);
      setToast(
        `AI extracted ${ext.question_count ?? incomingSections.reduce((a, s) => a + s.questions.length, 0)} questions across ${incomingSections.length} section(s) (${formatMarksValue(ext.extracted_total_marks ?? 0)} marks). Review and save!`
      );
    } catch {
      setError("Network error while scanning question paper. Please try again.");
    } finally {
      setScanning(false);
      setScanStatusText(null);
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      if (photosInputRef.current) photosInputRef.current.value = "";
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  }

  function openEditPaper(paper: QuestionPaperListItem) {
    setError(null);
    setToast(null);
    const next = paperToDraft(paper);
    setDraft(next);
    setExamPreset(
      (EXAM_NAME_PRESETS as readonly string[]).includes(next.exam_name)
        ? next.exam_name
        : "Custom"
    );
    setDirty(false);
    setView("builder");
  }

  function backToList() {
    if (
      dirty &&
      !window.confirm("You have unsaved changes. Return to saved papers list?")
    ) {
      return;
    }
    setDirty(false);
    setError(null);
    setView("list");
  }

  function updateDraft(patch: Partial<BuilderDraft>) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setToast(null);
  }

  function addSection(preset?: (typeof SECTION_PRESETS)[number]) {
    const letter = String.fromCharCode(65 + (draft.sections.length % 26));
    const newSec: QuestionPaperSection = preset
      ? {
          id: generateLocalId("sec"),
          title: preset.title,
          instructions: preset.instructions,
          questions: [createEmptyQuestion(preset.defaultType, preset.defaultMarks)],
        }
      : {
          id: generateLocalId("sec"),
          title: `Section ${letter} — Custom Section`,
          instructions: "",
          questions: [createEmptyQuestion("short", 2)],
        };
    updateDraft({ sections: [...draft.sections, newSec] });
  }

  function updateSection(secId: string, patch: Partial<QuestionPaperSection>) {
    updateDraft({
      sections: draft.sections.map((s) =>
        s.id === secId ? { ...s, ...patch } : s
      ),
    });
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= draft.sections.length) return;
    const copy = [...draft.sections];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    updateDraft({ sections: copy });
  }

  function deleteSection(secId: string) {
    if (
      draft.sections.length > 1 &&
      !window.confirm("Delete this section and all its questions?")
    ) {
      return;
    }
    updateDraft({
      sections: draft.sections.filter((s) => s.id !== secId),
    });
  }

  function addQuestion(secId: string, secTitle: string) {
    const guess = guessDefaultTypeForTitle(secTitle);
    const section = draft.sections.find((s) => s.id === secId);
    const lastQ = section?.questions[section.questions.length - 1];
    const qType = lastQ?.type ?? guess.type;
    const qMarks = lastQ?.marks ?? guess.marks;

    updateDraft({
      sections: draft.sections.map((s) =>
        s.id === secId
          ? {
              ...s,
              questions: [...s.questions, createEmptyQuestion(qType, qMarks)],
            }
          : s
      ),
    });
  }

  function updateQuestion(
    secId: string,
    qId: string,
    patch: Partial<QuestionPaperQuestion>
  ) {
    updateDraft({
      sections: draft.sections.map((s) => {
        if (s.id !== secId) return s;
        return {
          ...s,
          questions: s.questions.map((q) => {
            if (q.id !== qId) return q;
            const merged = { ...q, ...patch };
            if (patch.type === "mcq" && !merged.options) {
              merged.options = ["", "", "", ""];
            }
            if (patch.type && patch.type !== "mcq") {
              delete merged.options;
              delete merged.or_options;
            }
            return merged;
          }),
        };
      }),
    });
  }

  function duplicateQuestion(secId: string, qId: string) {
    updateDraft({
      sections: draft.sections.map((s) => {
        if (s.id !== secId) return s;
        const idx = s.questions.findIndex((q) => q.id === qId);
        if (idx === -1) return s;
        const orig = s.questions[idx];
        const copy: QuestionPaperQuestion = {
          ...orig,
          id: generateLocalId("q"),
          ...(orig.options
            ? {
                options: [...orig.options] as [string, string, string, string],
              }
            : {}),
          ...(orig.or_options
            ? {
                or_options: [...orig.or_options] as [
                  string,
                  string,
                  string,
                  string,
                ],
              }
            : {}),
        };
        const nextQs = [...s.questions];
        nextQs.splice(idx + 1, 0, copy);
        return { ...s, questions: nextQs };
      }),
    });
  }

  function moveQuestion(secId: string, qIndex: number, delta: -1 | 1) {
    updateDraft({
      sections: draft.sections.map((s) => {
        if (s.id !== secId) return s;
        const target = qIndex + delta;
        if (target < 0 || target >= s.questions.length) return s;
        const nextQs = [...s.questions];
        const [item] = nextQs.splice(qIndex, 1);
        nextQs.splice(target, 0, item);
        return { ...s, questions: nextQs };
      }),
    });
  }

  function deleteQuestion(secId: string, qId: string) {
    updateDraft({
      sections: draft.sections.map((s) =>
        s.id === secId
          ? { ...s, questions: s.questions.filter((q) => q.id !== qId) }
          : s
      ),
    });
  }

  function toggleOrQuestion(secId: string, q: QuestionPaperQuestion) {
    if (typeof q.or_text === "string") {
      updateDraft({
        sections: draft.sections.map((s) => {
          if (s.id !== secId) return s;
          return {
            ...s,
            questions: s.questions.map((item) => {
              if (item.id !== q.id) return item;
              const copy = { ...item };
              delete copy.or_text;
              delete copy.or_options;
              return copy;
            }),
          };
        }),
      });
    } else {
      updateQuestion(secId, q.id, {
        or_text: "",
        ...(q.type === "mcq" ? { or_options: ["", "", "", ""] } : {}),
      });
    }
  }

  async function savePaper(
    nextStatus: QuestionPaperStatus
  ): Promise<string | null> {
    setError(null);
    setToast(null);

    if (draft.title.trim().length < 2) {
      setError("Please enter a Paper Title (at least 2 characters).");
      return null;
    }
    if (draft.exam_name.trim().length < 2) {
      setError("Please enter an Exam Name.");
      return null;
    }

    setSaving(true);
    try {
      const payload = {
        title: draft.title.trim(),
        exam_name: draft.exam_name.trim(),
        class_id: draft.class_id || null,
        subject_id: draft.subject_id || null,
        exam_date: draft.exam_date || null,
        duration_minutes: Math.max(10, Math.round(Number(draft.duration_minutes) || 60)),
        max_marks: Math.max(1, Number(draft.max_marks) || 1),
        instructions: draft.instructions.trim() || null,
        layout_mode: draft.layout_mode,
        status: nextStatus,
        sections: draft.sections,
      };

      const isEdit = Boolean(draft.id);
      const res = await fetch(
        isEdit
          ? `/api/school/question-papers/${draft.id}`
          : "/api/school/question-papers",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        paper?: { id: string; status: QuestionPaperStatus };
        error?: string;
      };
      if (!res.ok || !json.paper) {
        setError(json.error || "Failed to save question paper.");
        return null;
      }

      setDraft((prev) => ({
        ...prev,
        id: json.paper!.id,
        status: json.paper!.status,
      }));
      setDirty(false);
      setToast(
        nextStatus === "ready"
          ? "Paper saved & marked Ready to Print!"
          : "Draft saved successfully!"
      );
      await mutate();
      return json.paper.id;
    } catch {
      setError("Network error while saving question paper.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicatePaper(paper: QuestionPaperListItem) {
    setBusyId(paper.id);
    setError(null);
    setToast(null);
    try {
      const res = await fetch("/api/school/question-papers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${paper.title} (Copy)`.slice(0, 180),
          exam_name: paper.exam_name,
          class_id: paper.class_id,
          subject_id: paper.subject_id,
          exam_date: paper.exam_date,
          duration_minutes: paper.duration_minutes,
          max_marks: paper.max_marks,
          instructions: paper.instructions,
          layout_mode: paper.layout_mode,
          status: "draft",
          sections: paper.sections,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        paper?: QuestionPaperListItem;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || "Failed to duplicate paper.");
        return;
      }
      setToast("Template duplicated as a new draft!");
      await mutate();
    } catch {
      setError("Network error while duplicating paper.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeletePaper(paper: QuestionPaperListItem) {
    if (
      !window.confirm(
        `Delete "${paper.title}"? This action cannot be undone.`
      )
    ) {
      return;
    }
    setBusyId(paper.id);
    setError(null);
    setToast(null);
    try {
      const res = await fetch(`/api/school/question-papers/${paper.id}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to delete paper.");
        return;
      }
      setToast("Question paper deleted.");
      await mutate();
    } catch {
      setError("Network error while deleting paper.");
    } finally {
      setBusyId(null);
    }
  }

  // Running question counter across all sections for crisp Indian-style numbering
  const questionStartOffsets = useMemo(() => {
    const offsets: number[] = [];
    let running = 1;
    for (const s of draft.sections) {
      offsets.push(running);
      running += s.questions.length;
    }
    return offsets;
  }, [draft.sections]);

  /* ---------------- BUILDER VIEW ---------------- */
  if (view === "builder") {
    return (
      <div className="space-y-4">
        {/* Sticky Builder Action & Marks Totalizer Bar */}
        <div
          className={`sticky z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-[#121212]/95 ${
            mode === "teacher" ? "-mx-4 top-16 rounded-none border-x-0 px-4 sm:mx-0 sm:rounded-2xl sm:border-x" : "top-2"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={backToList}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Papers
            </button>

            {/* Live Marks Totalizer Pill */}
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-extrabold tabular-nums ${
                marksMatched
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              }`}
            >
              {marksMatched ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" />
              )}
              <span>
                Assigned: {formatMarksValue(assignedMarks)} /{" "}
                {formatMarksValue(draft.max_marks)} Marks
              </span>
              {!marksMatched && (
                <span className="hidden text-[10px] font-bold sm:inline">
                  ({marksDiff > 0 ? `+${formatMarksValue(marksDiff)}` : formatMarksValue(marksDiff)})
                </span>
              )}
            </span>

            {dirty && (
              <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 sm:inline dark:bg-slate-800 dark:text-slate-300">
                Unsaved
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void savePaper("draft")}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void savePaper("ready")}
              className="nz-accent-btn inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold shadow-sm disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Save Ready
            </button>
            {draft.id && (
              <Link
                href={`/print/question-paper/${draft.id}?from=${fromParam}`}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
              >
                <Printer className="h-3.5 w-3.5" />
                Print PDF
              </Link>
            )}
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {toast && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {toast}
            </span>
            {draft.id && (
              <Link
                href={`/print/question-paper/${draft.id}?from=${fromParam}`}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <Printer className="h-3 w-3" /> Open A4 Print
              </Link>
            )}
          </div>
        )}

        {/* AI Question Paper Auto-Extractor Card */}
        <section
          id="ai-paper-scanner-card"
          className="relative overflow-hidden rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/90 via-violet-50/70 to-white p-4 shadow-xs dark:border-indigo-900/70 dark:from-indigo-950/40 dark:via-violet-950/30 dark:to-[#121212] sm:p-5"
        >
          {/* Hidden File Inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleAiExtractFiles(e.target.files, "images")}
          />
          <input
            ref={photosInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => void handleAiExtractFiles(e.target.files, "images")}
          />
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => void handleAiExtractFiles(e.target.files, "pdf")}
          />

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
                {scanning ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <ScanText className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Scan PDF / Photo (AI Auto-Fill)
                  </h2>
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                    Hindi &amp; English · Printed or Handwritten
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {scanning && scanStatusText
                    ? scanStatusText
                    : "Upload 1 PDF (up to 10MB) or 1–4 photos of an old/handwritten paper. Gemini Vision auto-fills sections, MCQs, OR choices & marks directly into the editor below."}
                </p>
                {draft.sections.some((s) => s.questions.some((q) => q.text.trim())) &&
                  !scanning && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-lg border border-indigo-200/80 bg-white/80 p-0.5 text-[10px] font-bold dark:border-indigo-800 dark:bg-slate-900/80">
                      <button
                        type="button"
                        onClick={() => setScanMode("replace")}
                        className={`rounded-md px-2 py-0.5 transition ${
                          scanMode === "replace"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        Replace Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => setScanMode("append")}
                        className={`rounded-md px-2 py-0.5 transition ${
                          scanMode === "append"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        Append Sections
                      </button>
                    </div>
                  )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={scanning}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5" />
                Take Photo
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => photosInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-60 dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-300"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                Upload Photos (1–4)
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-white px-3 py-2 text-xs font-bold text-violet-700 transition hover:bg-violet-50 disabled:opacity-60 dark:border-violet-700 dark:bg-slate-900 dark:text-violet-300"
              >
                <FileUp className="h-3.5 w-3.5" />
                Upload PDF
              </button>
            </div>
          </div>

          {scanning && (
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-indigo-100 dark:bg-indigo-950">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-500" />
            </div>
          )}
        </section>

        {/* Paper Header Setup */}
        <section className="erp-card space-y-4 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {draft.id ? "Edit Question Paper" : "New Question Paper"}
              </h2>
              <p className="text-[11px] text-slate-500">
                Supports full Hindi (Devanagari) &amp; English Unicode text.
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                draft.status === "ready"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {draft.status}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Class
              <select
                value={draft.class_id}
                onChange={(e) => updateDraft({ class_id: e.target.value })}
                className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="">Select class (optional)</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Subject
              <select
                value={draft.subject_id}
                onChange={(e) => updateDraft({ subject_id: e.target.value })}
                className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="">Select subject (optional)</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.code ? ` (${s.code})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Exam Name
              <select
                value={examPreset}
                onChange={(e) => {
                  const val = e.target.value;
                  setExamPreset(val);
                  if (val !== "Custom") {
                    updateDraft({ exam_name: val });
                  }
                }}
                className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                {EXAM_NAME_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </label>

            {examPreset === "Custom" && (
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Custom Exam Name *
                <input
                  value={draft.exam_name}
                  onChange={(e) => updateDraft({ exam_name: e.target.value })}
                  placeholder="e.g., Term 1 Assessment / त्रैमासिक परीक्षा"
                  style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                  className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
                />
              </label>
            )}

            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
              Paper Title *
              <input
                value={draft.title}
                onChange={(e) => updateDraft({ title: e.target.value })}
                placeholder="e.g., Class 10 Science — Half Yearly Paper / विज्ञान अर्धवार्षिक प्रश्न-पत्र"
                style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </label>

            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Exam Date
              <input
                type="date"
                value={draft.exam_date}
                onChange={(e) => updateDraft({ exam_date: e.target.value })}
                className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </label>

            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Max Marks *
              <input
                type="number"
                min={1}
                max={1000}
                step="0.5"
                value={draft.max_marks}
                onChange={(e) =>
                  updateDraft({ max_marks: Number(e.target.value) || 0 })
                }
                className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold tabular-nums text-slate-800"
              />
            </label>

            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span>
                  Time Duration ({formatDurationLabel(draft.duration_minutes)})
                </span>
                <input
                  type="number"
                  min={10}
                  max={600}
                  step={5}
                  value={draft.duration_minutes}
                  onChange={(e) =>
                    updateDraft({
                      duration_minutes: Math.round(Number(e.target.value) || 60),
                    })
                  }
                  className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-right text-[11px] font-bold tabular-nums text-slate-800"
                  aria-label="Duration in minutes"
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((dp) => (
                  <button
                    key={dp.minutes}
                    type="button"
                    onClick={() => updateDraft({ duration_minutes: dp.minutes })}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      draft.duration_minutes === dp.minutes
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {dp.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Default Print Layout
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateDraft({ layout_mode: "single" })}
                  className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                    draft.layout_mode === "single"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  1-Per-Page A4
                </button>
                <button
                  type="button"
                  onClick={() => updateDraft({ layout_mode: "two_up" })}
                  className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                    draft.layout_mode === "two_up"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  2-Per-Page
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                General Instructions / सामान्य निर्देश
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateDraft({ instructions: DEFAULT_INSTRUCTIONS_EN })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                >
                  <Sparkles className="h-3 w-3" /> English Preset
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateDraft({ instructions: DEFAULT_INSTRUCTIONS_HI })
                  }
                  style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300"
                >
                  <Sparkles className="h-3 w-3" /> हिन्दी निर्देश
                </button>
              </div>
            </div>
            <textarea
              rows={4}
              value={draft.instructions}
              onChange={(e) => updateDraft({ instructions: e.target.value })}
              placeholder="Write general exam instructions here..."
              style={{ fontFamily: DEVANAGARI_FONT_STACK, lineHeight: 1.7 }}
              className="block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800"
            />
          </div>
        </section>

        {/* Sections & Questions Builder */}
        <div className="space-y-4">
          {draft.sections.map((section, sIdx) => {
            const secMarks = computeSectionMarks(section);
            const startNo = questionStartOffsets[sIdx] ?? 1;

            return (
              <section
                key={section.id}
                className="erp-card overflow-hidden rounded-2xl"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/70">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        Part {sIdx + 1}
                      </span>
                      <span className="text-[11px] font-bold tabular-nums text-slate-500">
                        {section.questions.length} Q · {formatMarksValue(secMarks)}{" "}
                        Marks
                      </span>
                    </div>
                    <input
                      value={section.title}
                      onChange={(e) =>
                        updateSection(section.id, { title: e.target.value })
                      }
                      style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                      placeholder="Section Title (e.g., Section A — Multiple Choice Questions)"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 sm:text-sm"
                    />
                    <input
                      value={section.instructions ?? ""}
                      onChange={(e) =>
                        updateSection(section.id, {
                          instructions: e.target.value,
                        })
                      }
                      style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                      placeholder="Optional section instruction (e.g., Attempt any 4 questions)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] text-slate-600"
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={sIdx === 0}
                      onClick={() => moveSection(sIdx, -1)}
                      title="Move section up"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={sIdx === draft.sections.length - 1}
                      onClick={() => moveSection(sIdx, 1)}
                      title="Move section down"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSection(section.id)}
                      title="Delete section"
                      className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Questions */}
                <div className="divide-y divide-slate-200/70 p-3 sm:p-4 dark:divide-slate-800 space-y-3">
                  {section.questions.map((q, qIdx) => {
                    const qNum = startNo + qIdx;
                    const hasOr = typeof q.or_text === "string";

                    return (
                      <div
                        key={q.id}
                        className="rounded-xl border border-slate-200/90 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-900/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-900 px-1.5 font-mono text-[11px] font-extrabold text-white dark:bg-indigo-600">
                              Q{qNum}
                            </span>
                            <select
                              value={q.type}
                              onChange={(e) =>
                                updateQuestion(section.id, q.id, {
                                  type: e.target.value as QuestionType,
                                })
                              }
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700"
                            >
                              {QUESTION_TYPES.map((t) => (
                                <option key={t.value} value={t.value}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                              <span>Marks:</span>
                              <input
                                type="number"
                                min={0}
                                max={500}
                                step="0.5"
                                value={q.marks}
                                onChange={(e) =>
                                  updateQuestion(section.id, q.id, {
                                    marks: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center text-[11px] font-extrabold tabular-nums text-slate-900"
                              />
                            </label>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={qIdx === 0}
                              onClick={() => moveQuestion(section.id, qIdx, -1)}
                              title="Move question up"
                              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={qIdx === section.questions.length - 1}
                              onClick={() => moveQuestion(section.id, qIdx, 1)}
                              title="Move question down"
                              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateQuestion(section.id, q.id)}
                              title="Duplicate question"
                              className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteQuestion(section.id, q.id)}
                              title="Delete question"
                              className="rounded-md p-1 text-rose-500 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={q.text}
                          onChange={(e) =>
                            updateQuestion(section.id, q.id, {
                              text: e.target.value,
                            })
                          }
                          placeholder={
                            q.type === "fill_blank"
                              ? "Use _____ for blanks. Example: The capital of India is _____."
                              : "Type question text in English or हिन्दी..."
                          }
                          style={{
                            fontFamily: DEVANAGARI_FONT_STACK,
                            lineHeight: 1.65,
                          }}
                          className="block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 sm:text-sm"
                        />

                        {q.type === "mcq" && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {(["A", "B", "C", "D"] as const).map((lbl, oi) => (
                              <div key={lbl} className="flex items-center gap-1.5">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                  {lbl}
                                </span>
                                <input
                                  value={q.options?.[oi] ?? ""}
                                  onChange={(e) => {
                                    const opts = (
                                      q.options ? [...q.options] : ["", "", "", ""]
                                    ) as [string, string, string, string];
                                    opts[oi] = e.target.value;
                                    updateQuestion(section.id, q.id, {
                                      options: opts,
                                    });
                                  }}
                                  placeholder={`Option ${lbl}`}
                                  style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        {hasOr && (
                          <div className="space-y-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-2.5 dark:border-amber-800 dark:bg-amber-950/20">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                              OR / अथवा Alternative Question
                            </p>
                            <textarea
                              rows={2}
                              value={q.or_text ?? ""}
                              onChange={(e) =>
                                updateQuestion(section.id, q.id, {
                                  or_text: e.target.value,
                                })
                              }
                              placeholder="Alternative question text..."
                              style={{
                                fontFamily: DEVANAGARI_FONT_STACK,
                                lineHeight: 1.65,
                              }}
                              className="block w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                            />
                            {q.type === "mcq" && (
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                {(["A", "B", "C", "D"] as const).map((lbl, oi) => (
                                  <input
                                    key={`or-${lbl}`}
                                    value={q.or_options?.[oi] ?? ""}
                                    onChange={(e) => {
                                      const opts = (
                                        q.or_options
                                          ? [...q.or_options]
                                          : ["", "", "", ""]
                                      ) as [string, string, string, string];
                                      opts[oi] = e.target.value;
                                      updateQuestion(section.id, q.id, {
                                        or_options: opts,
                                      });
                                    }}
                                    placeholder={`OR Option ${lbl}`}
                                    style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                                    className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[11px] text-slate-800"
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => toggleOrQuestion(section.id, q)}
                            className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                              hasOr
                                ? "border-amber-300 bg-amber-100 text-amber-800"
                                : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {hasOr ? "Remove OR / अथवा" : "+ Add OR / अथवा"}
                          </button>
                          <input
                            value={q.answer_hint ?? ""}
                            onChange={(e) =>
                              updateQuestion(section.id, q.id, {
                                answer_hint: e.target.value,
                              })
                            }
                            placeholder="Optional Answer Key hint (printed only when Answer Key is ON)"
                            style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                            className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700"
                          />
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => addQuestion(section.id, section.title)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100/70 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-300"
                  >
                    <Plus className="h-4 w-4" />
                    Add Question to {section.title.split("—")[0].trim()}
                  </button>
                </div>
              </section>
            );
          })}

          {/* Add New Section Bar */}
          <div className="erp-card space-y-2.5 rounded-2xl p-4">
            <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
              + Add Section Preset
            </p>
            <div className="flex flex-wrap gap-2">
              {SECTION_PRESETS.map((sp) => (
                <button
                  key={sp.title}
                  type="button"
                  onClick={() => addSection(sp)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {sp.title.split("—")[1]?.trim() ?? sp.title}
                </button>
              ))}
              <button
                type="button"
                onClick={() => addSection()}
                className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Custom Section
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- SAVED PAPERS LIST VIEW ---------------- */
  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
            Question Papers
          </h1>
          <p className="text-xs text-slate-500">
            {mode === "teacher"
              ? "Build, save, duplicate, and print Hindi/English A4 exam question papers."
              : "Review all teacher-created papers across the school and print bulk A4 PDFs."}
          </p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openNewPaper(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
            >
              <ScanText className="h-4 w-4" />
              Scan PDF / Photo
            </button>
            <button
              type="button"
              onClick={() => openNewPaper(false)}
              className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold shadow-sm"
            >
              <Plus className="h-4 w-4" />
              New Question Paper
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="erp-card grid grid-cols-1 gap-2.5 rounded-2xl p-3 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search paper title, exam, subject, teacher..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-medium text-slate-800"
          />
        </div>
        <select
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="">Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="">All</option>
            <option value="ready">Ready</option>
            <option value="draft">Draft</option>
          </select>
        </div>
      </div>

      {loadErr && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          {loadErr instanceof Error
            ? loadErr.message
            : "Failed to load question papers."}
        </div>
      )}

      {isLoading && !data ? (
        <div className="flex items-center justify-center py-14 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading question papers...
        </div>
      ) : papers.length === 0 ? (
        <div className="erp-card flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300">
            <FileText className="h-6 w-6" />
          </span>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              No question papers yet
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Create your first structured Hindi or English exam paper with one-click A4 PDF printing.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => openNewPaper(false)}
              className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
            >
              <Plus className="h-4 w-4" />
              Create Question Paper
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {papers.map((p) => {
            const matched =
              Math.abs(p.total_assigned_marks - p.max_marks) < 0.001;
            const busy = busyId === p.id;
            return (
              <article
                key={p.id}
                className="erp-card flex flex-col justify-between gap-3 rounded-2xl p-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {p.exam_name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          p.status === "ready"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {p.status}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {p.layout_mode === "two_up" ? "2-Up" : "1-Up A4"}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                        matched
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                      }`}
                    >
                      {formatMarksValue(p.total_assigned_marks)}/
                      {formatMarksValue(p.max_marks)} M
                    </span>
                  </div>

                  <h3
                    className="text-sm font-extrabold leading-snug text-slate-900 dark:text-white"
                    style={{ fontFamily: DEVANAGARI_FONT_STACK }}
                  >
                    {p.title}
                  </h3>

                  <p className="text-[11px] font-medium text-slate-500">
                    {p.class_label ?? "All Classes"} ·{" "}
                    {p.subject_name ?? "General Subject"} ·{" "}
                    {formatDurationLabel(p.duration_minutes)} ·{" "}
                    {p.question_count} Qs
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {p.exam_date
                      ? `Exam: ${formatShortDate(p.exam_date)}`
                      : "Date not set"}
                    {p.teacher_name ? ` · By ${toTitleCase(p.teacher_name)}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <Link
                    href={`/print/question-paper/${p.id}?from=${fromParam}`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print / PDF
                  </Link>
                  {p.can_edit && (
                    <button
                      type="button"
                      onClick={() => openEditPaper(p)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Edit
                    </button>
                  )}
                  {canCreate && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDuplicatePaper(p)}
                      title="Duplicate template"
                      className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Duplicate
                    </button>
                  )}
                  {p.can_delete && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeletePaper(p)}
                      title="Delete paper"
                      className="rounded-xl border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
