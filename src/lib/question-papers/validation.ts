import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import type {
  QuestionPaperLayoutMode,
  QuestionPaperQuestion,
  QuestionPaperSection,
  QuestionPaperStatus,
  QuestionType,
} from "@/types/question-papers";

const VALID_TYPES = new Set<QuestionType>([
  "mcq",
  "short",
  "long",
  "fill_blank",
  "true_false",
]);

const VALID_LAYOUTS = new Set<QuestionPaperLayoutMode>(["single", "two_up"]);
const VALID_STATUSES = new Set<QuestionPaperStatus>(["draft", "ready"]);

export interface ValidatedQuestionPaperCreate {
  title: string;
  exam_name: string;
  class_id: string | null;
  subject_id: string | null;
  exam_date: string | null;
  duration_minutes: number;
  max_marks: number;
  instructions: string | null;
  sections: QuestionPaperSection[];
  layout_mode: QuestionPaperLayoutMode;
  status: QuestionPaperStatus;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function cleanOptionsTuple(
  raw: unknown
): [string, string, string, string] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return [
    String(raw[0] ?? "").slice(0, 500),
    String(raw[1] ?? "").slice(0, 500),
    String(raw[2] ?? "").slice(0, 500),
    String(raw[3] ?? "").slice(0, 500),
  ];
}

export function sanitizeSections(
  raw: unknown
): ValidationResult<QuestionPaperSection[]> {
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Sections must be a valid array." };
  }
  if (raw.length > 20) {
    return { ok: false, error: "Maximum 20 sections allowed per question paper." };
  }

  const sections: QuestionPaperSection[] = [];
  for (let si = 0; si < raw.length; si += 1) {
    const sObj = (raw[si] ?? {}) as Record<string, unknown>;
    const secId =
      typeof sObj.id === "string" && sObj.id.trim()
        ? sObj.id.trim().slice(0, 64)
        : `sec_${si + 1}`;
    const secTitle = String(sObj.title ?? "").trim().slice(0, 200);
    const secInstructions = String(sObj.instructions ?? "").trim().slice(0, 600);
    const rawQuestions = Array.isArray(sObj.questions) ? sObj.questions : [];

    if (rawQuestions.length > 100) {
      return {
        ok: false,
        error: `Section "${secTitle || si + 1}" exceeds 100 questions.`,
      };
    }

    const questions: QuestionPaperQuestion[] = [];
    for (let qi = 0; qi < rawQuestions.length; qi += 1) {
      const qObj = (rawQuestions[qi] ?? {}) as Record<string, unknown>;
      const qId =
        typeof qObj.id === "string" && qObj.id.trim()
          ? qObj.id.trim().slice(0, 64)
          : `q_${si + 1}_${qi + 1}`;
      const rawType = String(qObj.type ?? "short").trim().toLowerCase() as QuestionType;
      const type: QuestionType = VALID_TYPES.has(rawType) ? rawType : "short";
      const text = String(qObj.text ?? "").slice(0, 4000);
      const numMarks = Number(qObj.marks ?? 0);
      if (!Number.isFinite(numMarks) || numMarks < 0 || numMarks > 500) {
        return {
          ok: false,
          error: `Invalid marks value in section ${si + 1}, question ${qi + 1}.`,
        };
      }
      const marks = Math.round(numMarks * 100) / 100;

      const orTextRaw =
        typeof qObj.or_text === "string" ? qObj.or_text.slice(0, 4000) : "";
      const answerHintRaw =
        typeof qObj.answer_hint === "string"
          ? qObj.answer_hint.slice(0, 2000)
          : "";

      const question: QuestionPaperQuestion = {
        id: qId,
        type,
        text,
        marks,
      };

      if (type === "mcq") {
        question.options = cleanOptionsTuple(qObj.options) ?? ["", "", "", ""];
      }
      if (orTextRaw.trim().length > 0) {
        question.or_text = orTextRaw;
        if (type === "mcq" && Array.isArray(qObj.or_options)) {
          question.or_options = cleanOptionsTuple(qObj.or_options);
        }
      }
      if (answerHintRaw.trim().length > 0) {
        question.answer_hint = answerHintRaw;
      }

      questions.push(question);
    }

    sections.push({
      id: secId,
      title: secTitle || `Section ${String.fromCharCode(65 + (si % 26))}`,
      ...(secInstructions ? { instructions: secInstructions } : {}),
      questions,
    });
  }

  return { ok: true, data: sections };
}

function parseOptionalUuid(
  value: unknown,
  label: string
): ValidationResult<string | null> {
  if (value === null || value === undefined || value === "") {
    return { ok: true, data: null };
  }
  const str = String(value).trim();
  if (!isValidUuid(str)) {
    return { ok: false, error: `${label} must be a valid UUID.` };
  }
  return { ok: true, data: str };
}

export function validateQuestionPaperCreate(
  rawBody: unknown
): ValidationResult<ValidatedQuestionPaperCreate> {
  if (!rawBody || typeof rawBody !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const b = rawBody as Record<string, unknown>;

  const title = String(b.title ?? "").trim().slice(0, 180);
  if (title.length < 2) {
    return { ok: false, error: "Paper Title must be at least 2 characters." };
  }

  const examName = String(b.exam_name ?? "Unit Test").trim().slice(0, 100);
  if (examName.length < 2) {
    return { ok: false, error: "Exam Name must be at least 2 characters." };
  }

  const classRes = parseOptionalUuid(b.class_id, "Class");
  if (!classRes.ok) return classRes;

  const subjectRes = parseOptionalUuid(b.subject_id, "Subject");
  if (!subjectRes.ok) return subjectRes;

  const rawDate = String(b.exam_date ?? "").trim();
  if (rawDate && !isValidIsoDate(rawDate)) {
    return { ok: false, error: "Exam date must be a valid YYYY-MM-DD date." };
  }

  const duration = Math.round(Number(b.duration_minutes ?? 180));
  if (!Number.isFinite(duration) || duration < 10 || duration > 600) {
    return {
      ok: false,
      error: "Duration must be between 10 and 600 minutes.",
    };
  }

  const maxMarksRaw = Number(b.max_marks ?? 100);
  if (!Number.isFinite(maxMarksRaw) || maxMarksRaw < 1 || maxMarksRaw > 1000) {
    return { ok: false, error: "Max Marks must be between 1 and 1000." };
  }
  const maxMarks = Math.round(maxMarksRaw * 100) / 100;

  const instructionsRaw = String(b.instructions ?? "").trim().slice(0, 4000);

  const secRes = sanitizeSections(b.sections ?? []);
  if (!secRes.ok) return secRes;

  const layoutRaw = String(b.layout_mode ?? "single").trim() as QuestionPaperLayoutMode;
  const layoutMode: QuestionPaperLayoutMode = VALID_LAYOUTS.has(layoutRaw)
    ? layoutRaw
    : "single";

  const statusRaw = String(b.status ?? "draft").trim() as QuestionPaperStatus;
  const status: QuestionPaperStatus = VALID_STATUSES.has(statusRaw)
    ? statusRaw
    : "draft";

  return {
    ok: true,
    data: {
      title,
      exam_name: examName,
      class_id: classRes.data,
      subject_id: subjectRes.data,
      exam_date: rawDate || null,
      duration_minutes: duration,
      max_marks: maxMarks,
      instructions: instructionsRaw || null,
      sections: secRes.data,
      layout_mode: layoutMode,
      status,
    },
  };
}

export function validateQuestionPaperPatch(
  rawBody: unknown
): ValidationResult<Partial<ValidatedQuestionPaperCreate>> {
  if (!rawBody || typeof rawBody !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const b = rawBody as Record<string, unknown>;
  const updates: Partial<ValidatedQuestionPaperCreate> = {};

  if ("title" in b) {
    const title = String(b.title ?? "").trim().slice(0, 180);
    if (title.length < 2) {
      return { ok: false, error: "Paper Title must be at least 2 characters." };
    }
    updates.title = title;
  }

  if ("exam_name" in b) {
    const examName = String(b.exam_name ?? "").trim().slice(0, 100);
    if (examName.length < 2) {
      return { ok: false, error: "Exam Name must be at least 2 characters." };
    }
    updates.exam_name = examName;
  }

  if ("class_id" in b) {
    const res = parseOptionalUuid(b.class_id, "Class");
    if (!res.ok) return res;
    updates.class_id = res.data;
  }

  if ("subject_id" in b) {
    const res = parseOptionalUuid(b.subject_id, "Subject");
    if (!res.ok) return res;
    updates.subject_id = res.data;
  }

  if ("exam_date" in b) {
    const rawDate = String(b.exam_date ?? "").trim();
    if (rawDate && !isValidIsoDate(rawDate)) {
      return { ok: false, error: "Exam date must be a valid YYYY-MM-DD date." };
    }
    updates.exam_date = rawDate || null;
  }

  if ("duration_minutes" in b) {
    const duration = Math.round(Number(b.duration_minutes));
    if (!Number.isFinite(duration) || duration < 10 || duration > 600) {
      return {
        ok: false,
        error: "Duration must be between 10 and 600 minutes.",
      };
    }
    updates.duration_minutes = duration;
  }

  if ("max_marks" in b) {
    const maxMarksRaw = Number(b.max_marks);
    if (!Number.isFinite(maxMarksRaw) || maxMarksRaw < 1 || maxMarksRaw > 1000) {
      return { ok: false, error: "Max Marks must be between 1 and 1000." };
    }
    updates.max_marks = Math.round(maxMarksRaw * 100) / 100;
  }

  if ("instructions" in b) {
    const instructionsRaw = String(b.instructions ?? "").trim().slice(0, 4000);
    updates.instructions = instructionsRaw || null;
  }

  if ("sections" in b) {
    const secRes = sanitizeSections(b.sections);
    if (!secRes.ok) return secRes;
    updates.sections = secRes.data;
  }

  if ("layout_mode" in b) {
    const layoutRaw = String(b.layout_mode ?? "").trim() as QuestionPaperLayoutMode;
    if (!VALID_LAYOUTS.has(layoutRaw)) {
      return { ok: false, error: "Layout mode must be 'single' or 'two_up'." };
    }
    updates.layout_mode = layoutRaw;
  }

  if ("status" in b) {
    const statusRaw = String(b.status ?? "").trim() as QuestionPaperStatus;
    if (!VALID_STATUSES.has(statusRaw)) {
      return { ok: false, error: "Status must be 'draft' or 'ready'." };
    }
    updates.status = statusRaw;
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid fields provided for update." };
  }

  return { ok: true, data: updates };
}
