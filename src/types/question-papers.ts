export type QuestionType =
  | "mcq"
  | "short"
  | "long"
  | "fill_blank"
  | "true_false";

export type QuestionPaperLayoutMode = "single" | "two_up";

export type QuestionPaperStatus = "draft" | "ready";

export interface QuestionPaperQuestion {
  id: string;
  type: QuestionType;
  text: string;
  marks: number;
  options?: [string, string, string, string];
  or_text?: string;
  or_options?: [string, string, string, string];
  answer_hint?: string;
}

export interface QuestionPaperSection {
  id: string;
  title: string;
  instructions?: string;
  questions: QuestionPaperQuestion[];
}

export interface QuestionPaperRecord {
  id: string;
  school_id: string;
  academic_session_id: string | null;
  class_id: string | null;
  subject_id: string | null;
  teacher_id: string | null;
  created_by: string | null;
  title: string;
  exam_name: string;
  exam_date: string | null;
  duration_minutes: number;
  max_marks: number;
  instructions: string | null;
  sections: QuestionPaperSection[];
  layout_mode: QuestionPaperLayoutMode;
  status: QuestionPaperStatus;
  created_at: string;
  updated_at: string;
}

export interface QuestionPaperListItem extends QuestionPaperRecord {
  class_label: string | null;
  subject_name: string | null;
  teacher_name: string | null;
  total_assigned_marks: number;
  question_count: number;
  is_owner: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export interface QuestionPaperMetaClass {
  id: string;
  name: string;
  section: string;
  label: string;
}

export interface QuestionPaperMetaSubject {
  id: string;
  name: string;
  code: string | null;
}

export interface QuestionPapersListResponse {
  papers: QuestionPaperListItem[];
  meta?: {
    classes: QuestionPaperMetaClass[];
    subjects: QuestionPaperMetaSubject[];
    teacherId: string | null;
    role: string;
    canCreate: boolean;
  };
}

export interface PrintableQuestionPaperPayload {
  paper: QuestionPaperRecord;
  class_label: string | null;
  subject_name: string | null;
  teacher_name: string | null;
  session_name: string | null;
  school: {
    name: string;
    school_code: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  settings: {
    tagline: string | null;
    udise_code: string | null;
    short_name: string | null;
  };
  can_edit: boolean;
}

export const QUESTION_TYPES: {
  value: QuestionType;
  label: string;
  shortLabel: string;
}[] = [
  { value: "mcq", label: "Multiple Choice (MCQ)", shortLabel: "MCQ" },
  { value: "fill_blank", label: "Fill in the Blanks", shortLabel: "Fill Blank" },
  { value: "true_false", label: "True / False", shortLabel: "True/False" },
  { value: "short", label: "Short Answer", shortLabel: "Short" },
  { value: "long", label: "Long Answer", shortLabel: "Long" },
];

export const EXAM_NAME_PRESETS = [
  "Unit Test",
  "Quarterly Exam",
  "Half Yearly Exam",
  "Annual Exam",
  "Pre-Board Exam",
  "Custom",
] as const;

export const DURATION_PRESETS: { label: string; minutes: number }[] = [
  { label: "45 Min", minutes: 45 },
  { label: "1 Hour", minutes: 60 },
  { label: "1 Hr 30 Min", minutes: 90 },
  { label: "2 Hours", minutes: 120 },
  { label: "2 Hr 30 Min", minutes: 150 },
  { label: "3 Hours", minutes: 180 },
];

export const SECTION_PRESETS: {
  title: string;
  instructions: string;
  defaultType: QuestionType;
  defaultMarks: number;
}[] = [
  {
    title: "Section A — Multiple Choice Questions",
    instructions: "Choose the correct option for each question.",
    defaultType: "mcq",
    defaultMarks: 1,
  },
  {
    title: "Section B — Fill in the Blanks",
    instructions: "Fill in each blank with the most appropriate word.",
    defaultType: "fill_blank",
    defaultMarks: 1,
  },
  {
    title: "Section C — True / False",
    instructions: "Write True or False against each statement.",
    defaultType: "true_false",
    defaultMarks: 1,
  },
  {
    title: "Section D — Short Answer Questions",
    instructions: "Answer the following questions briefly.",
    defaultType: "short",
    defaultMarks: 3,
  },
  {
    title: "Section E — Long Answer Questions",
    instructions: "Answer the following questions in detail.",
    defaultType: "long",
    defaultMarks: 5,
  },
];

export const DEFAULT_INSTRUCTIONS_EN = [
  "1. All questions are compulsory unless stated otherwise.",
  "2. Write your Name, Class, Section, and Roll Number neatly on the answer sheet.",
  "3. Marks allotted to each question are indicated against it.",
  "4. Maintain neat handwriting and write answers in proper sequence.",
].join("\n");

export const DEFAULT_INSTRUCTIONS_HI = [
  "1. सभी प्रश्न अनिवार्य हैं, जब तक कि अन्यथा न कहा गया हो।",
  "2. उत्तर-पुस्तिका पर अपना नाम, कक्षा, वर्ग और अनुक्रमांक स्पष्ट रूप से लिखें।",
  "3. प्रत्येक प्रश्न के सामने उसके निर्धारित अंक दिए गए हैं।",
  "4. स्वच्छ एवं सुंदर लेख में क्रमानुसार उत्तर लिखें।",
].join("\n");

export const DEVANAGARI_FONT_STACK =
  '"Noto Sans Devanagari", "Nirmala UI", "Mangal", "Kohinoor Devanagari", "Lohit Devanagari", "Inter", system-ui, -apple-system, sans-serif';

export function formatDurationLabel(minutes: number): string {
  const safe = Math.max(0, Math.round(Number(minutes) || 0));
  if (safe === 0) return "—";
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins} Min`;
  if (mins === 0) return hrs === 1 ? "1 Hour" : `${hrs} Hours`;
  return hrs === 1 ? `1 Hr ${mins} Min` : `${hrs} Hrs ${mins} Min`;
}

export function computeSectionMarks(section: QuestionPaperSection): number {
  const sum = (section.questions ?? []).reduce(
    (acc, q) => acc + (Number.isFinite(Number(q.marks)) ? Number(q.marks) : 0),
    0
  );
  return Math.round(sum * 100) / 100;
}

export function computePaperAssignedMarks(
  sections: QuestionPaperSection[]
): number {
  const sum = (sections ?? []).reduce(
    (acc, s) => acc + computeSectionMarks(s),
    0
  );
  return Math.round(sum * 100) / 100;
}

export function computePaperQuestionCount(
  sections: QuestionPaperSection[]
): number {
  return (sections ?? []).reduce(
    (acc, s) => acc + (s.questions?.length ?? 0),
    0
  );
}

export function formatMarksValue(marks: number): string {
  const n = Math.round((Number(marks) || 0) * 100) / 100;
  return Number.isInteger(n) ? String(n) : String(n);
}

export function generateLocalId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}
