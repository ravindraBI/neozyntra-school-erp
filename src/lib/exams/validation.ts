import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { normalizeSqlTime } from "@/lib/timetable/validation";
import {
  isExamStatus,
  isExamType,
  type ExamStatus,
  type ExamType,
} from "@/types/exams";

type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function validateExamCreate(
  raw: unknown
): ValidationResult<{
  academic_session_id: string | null;
  name: string;
  exam_type: ExamType;
  start_date: string | null;
  end_date: string | null;
  status: ExamStatus;
  passing_percentage: number;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const sessionRaw = body.academic_session_id
    ? String(body.academic_session_id).trim()
    : "";
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic session ID." };
  }

  const name = String(body.name ?? "").trim();
  if (name.length < 2 || name.length > 100) {
    return {
      ok: false,
      error: "Exam name must be between 2 and 100 characters.",
    };
  }

  const exam_type = body.exam_type === undefined ? "term" : body.exam_type;
  if (!isExamType(exam_type)) {
    return { ok: false, error: "Invalid exam type selected." };
  }

  const status = body.status === undefined ? "draft" : body.status;
  if (!isExamStatus(status)) {
    return {
      ok: false,
      error: "Status must be one of: draft, scheduled, marks_entry, published.",
    };
  }

  const startRaw = body.start_date ? String(body.start_date).trim() : "";
  const endRaw = body.end_date ? String(body.end_date).trim() : "";
  if (startRaw && !isValidIsoDate(startRaw)) {
    return { ok: false, error: "start_date must be a valid YYYY-MM-DD date." };
  }
  if (endRaw && !isValidIsoDate(endRaw)) {
    return { ok: false, error: "end_date must be a valid YYYY-MM-DD date." };
  }
  if (startRaw && endRaw && endRaw < startRaw) {
    return {
      ok: false,
      error: "End date must be on or after the start date.",
    };
  }

  let passing_percentage = 33;
  if (
    body.passing_percentage !== undefined &&
    body.passing_percentage !== null &&
    String(body.passing_percentage).trim() !== ""
  ) {
    const pp = Number(body.passing_percentage);
    if (!Number.isFinite(pp) || pp < 0 || pp > 100) {
      return {
        ok: false,
        error: "Passing percentage must be between 0 and 100.",
      };
    }
    passing_percentage = Math.round(pp * 100) / 100;
  }

  return {
    ok: true,
    data: {
      academic_session_id: sessionRaw || null,
      name,
      exam_type,
      start_date: startRaw || null,
      end_date: endRaw || null,
      status,
      passing_percentage,
    },
  };
}

export function validateExamUpdate(
  raw: unknown
): ValidationResult<{
  name?: string;
  exam_type?: ExamType;
  start_date?: string | null;
  end_date?: string | null;
  status?: ExamStatus;
  passing_percentage?: number;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const updates: {
    name?: string;
    exam_type?: ExamType;
    start_date?: string | null;
    end_date?: string | null;
    status?: ExamStatus;
    passing_percentage?: number;
  } = {};

  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 100) {
      return {
        ok: false,
        error: "Exam name must be between 2 and 100 characters.",
      };
    }
    updates.name = name;
  }
  if ("exam_type" in body && body.exam_type !== undefined) {
    if (!isExamType(body.exam_type)) {
      return { ok: false, error: "Invalid exam type." };
    }
    updates.exam_type = body.exam_type;
  }
  if ("status" in body && body.status !== undefined) {
    if (!isExamStatus(body.status)) {
      return {
        ok: false,
        error: "Status must be one of: draft, scheduled, marks_entry, published.",
      };
    }
    updates.status = body.status;
  }
  if ("start_date" in body) {
    const val = body.start_date ? String(body.start_date).trim() : "";
    if (val && !isValidIsoDate(val)) {
      return { ok: false, error: "start_date must be a valid YYYY-MM-DD date." };
    }
    updates.start_date = val || null;
  }
  if ("end_date" in body) {
    const val = body.end_date ? String(body.end_date).trim() : "";
    if (val && !isValidIsoDate(val)) {
      return { ok: false, error: "end_date must be a valid YYYY-MM-DD date." };
    }
    updates.end_date = val || null;
  }
  if ("passing_percentage" in body && body.passing_percentage !== undefined) {
    const pp = Number(body.passing_percentage);
    if (!Number.isFinite(pp) || pp < 0 || pp > 100) {
      return {
        ok: false,
        error: "Passing percentage must be between 0 and 100.",
      };
    }
    updates.passing_percentage = Math.round(pp * 100) / 100;
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid fields provided to update." };
  }
  if (
    updates.start_date &&
    updates.end_date &&
    updates.end_date < updates.start_date
  ) {
    return { ok: false, error: "End date must be on or after the start date." };
  }

  return { ok: true, data: updates };
}

export function validateScheduleUpsert(
  raw: unknown
): ValidationResult<{
  exam_id: string;
  class_id: string;
  subject_id: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  room_no: string | null;
  max_theory_marks: number;
  max_practical_marks: number | null;
  passing_marks: number;
  include_in_total: boolean | null;
  include_in_percentage: boolean | null;
  include_in_result: boolean | null;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const exam_id = String(body.exam_id ?? "").trim();
  const class_id = String(body.class_id ?? "").trim();
  const subject_id = String(body.subject_id ?? "").trim();
  if (!isValidUuid(exam_id)) return { ok: false, error: "Valid exam_id is required." };
  if (!isValidUuid(class_id)) return { ok: false, error: "Valid class_id is required." };
  if (!isValidUuid(subject_id)) return { ok: false, error: "Valid subject_id is required." };

  const dateRaw = body.exam_date ? String(body.exam_date).trim() : "";
  if (dateRaw && !isValidIsoDate(dateRaw)) {
    return { ok: false, error: "exam_date must be a valid YYYY-MM-DD date." };
  }

  let start_time: string | null = null;
  let end_time: string | null = null;
  if (body.start_time !== undefined && body.start_time !== null && String(body.start_time).trim() !== "") {
    const sRes = normalizeSqlTime(body.start_time);
    if (!sRes.ok) return { ok: false, error: `Start time: ${sRes.error}` };
    start_time = sRes.value;
  }
  if (body.end_time !== undefined && body.end_time !== null && String(body.end_time).trim() !== "") {
    const eRes = normalizeSqlTime(body.end_time);
    if (!eRes.ok) return { ok: false, error: `End time: ${eRes.error}` };
    end_time = eRes.value;
  }
  if (start_time && end_time && end_time <= start_time) {
    return { ok: false, error: "End time must be later than start time." };
  }

  const roomRaw = body.room_no ? String(body.room_no).trim() : "";
  if (roomRaw.length > 40) {
    return { ok: false, error: "Room number must be 40 characters or fewer." };
  }

  const maxTheory = Number(body.max_theory_marks);
  if (!Number.isFinite(maxTheory) || maxTheory < 0 || maxTheory > 500) {
    return {
      ok: false,
      error: "Max theory marks must be a number between 0 and 500.",
    };
  }

  let maxPractical: number | null = null;
  if (
    body.max_practical_marks !== undefined &&
    body.max_practical_marks !== null &&
    String(body.max_practical_marks).trim() !== ""
  ) {
    const mp = Number(body.max_practical_marks);
    if (!Number.isFinite(mp) || mp < 0 || mp > 500) {
      return {
        ok: false,
        error: "Max practical marks must be a number between 0 and 500.",
      };
    }
    maxPractical = mp;
  }

  const passingMarks = Number(body.passing_marks);
  if (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > 1000) {
    return {
      ok: false,
      error: "Passing marks must be a valid non-negative number.",
    };
  }

  return {
    ok: true,
    data: {
      exam_id,
      class_id,
      subject_id,
      exam_date: dateRaw || null,
      start_time,
      end_time,
      room_no: roomRaw || null,
      max_theory_marks: maxTheory,
      max_practical_marks: maxPractical,
      passing_marks: passingMarks,
      include_in_total:
        typeof body.include_in_total === "boolean"
          ? body.include_in_total
          : null,
      include_in_percentage:
        typeof body.include_in_percentage === "boolean"
          ? body.include_in_percentage
          : null,
      include_in_result:
        typeof body.include_in_result === "boolean"
          ? body.include_in_result
          : null,
    },
  };
}

export function validateScheduleCopyPayload(
  raw: unknown
): ValidationResult<{
  exam_id: string;
  source_class_id: string;
  target_class_ids: string[];
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const exam_id = String(body.exam_id ?? "").trim();
  const source_class_id = String(body.source_class_id ?? "").trim();

  if (!isValidUuid(exam_id)) return { ok: false, error: "Valid exam_id is required." };
  if (!isValidUuid(source_class_id)) {
    return { ok: false, error: "Valid sourceClassId is required." };
  }
  if (!Array.isArray(body.targetClassIds)) {
    return { ok: false, error: "targetClassIds must be an array." };
  }

  const target_class_ids = Array.from(
    new Set(
      body.targetClassIds
        .map((id) => String(id ?? "").trim())
        .filter((id) => isValidUuid(id) && id !== source_class_id)
    )
  );
  if (target_class_ids.length === 0) {
    return {
      ok: false,
      error: "Select at least one target class different from the source class.",
    };
  }

  return { ok: true, data: { exam_id, source_class_id, target_class_ids } };
}

export interface MarksSaveRecordInput {
  student_id: string;
  theory_marks: number | null;
  practical_marks: number | null;
  is_absent: boolean;
  remarks: string | null;
}

export function validateMarksSavePayload(
  raw: unknown
): ValidationResult<{
  exam_schedule_id: string;
  records: MarksSaveRecordInput[];
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const exam_schedule_id = String(body.exam_schedule_id ?? "").trim();
  if (!isValidUuid(exam_schedule_id)) {
    return { ok: false, error: "Valid exam_schedule_id is required." };
  }

  if (!Array.isArray(body.records) || body.records.length === 0) {
    return { ok: false, error: "Provide at least one student marks record." };
  }
  if (body.records.length > 500) {
    return { ok: false, error: "Maximum 500 records allowed per save batch." };
  }

  const deduped = new Map<string, MarksSaveRecordInput>();

  for (let i = 0; i < body.records.length; i++) {
    const item = body.records[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Invalid marks record at index ${i}.` };
    }
    const student_id = String(item.student_id ?? "").trim();
    if (!isValidUuid(student_id)) {
      return { ok: false, error: `Invalid student_id at index ${i}.` };
    }
    const is_absent = Boolean(item.is_absent);

    const parseNum = (v: unknown): number | null => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      const num = Number(v);
      return Number.isFinite(num) ? num : NaN;
    };

    const theory = parseNum(item.theory_marks);
    const practical = parseNum(item.practical_marks);

    if (theory !== null && Number.isNaN(theory)) {
      return { ok: false, error: `Invalid theory marks at row ${i + 1}.` };
    }
    if (practical !== null && Number.isNaN(practical)) {
      return { ok: false, error: `Invalid practical marks at row ${i + 1}.` };
    }
    if (
      !is_absent &&
      theory !== null &&
      Math.abs(theory * 2 - Math.round(theory * 2)) > 1e-6
    ) {
      return {
        ok: false,
        error: `Theory marks must be in 0.5 increments at row ${i + 1}.`,
      };
    }
    if (
      !is_absent &&
      practical !== null &&
      Math.abs(practical * 2 - Math.round(practical * 2)) > 1e-6
    ) {
      return {
        ok: false,
        error: `Practical marks must be in 0.5 increments at row ${i + 1}.`,
      };
    }

    const remarksRaw =
      item.remarks !== null && item.remarks !== undefined
        ? String(item.remarks).trim()
        : "";
    if (remarksRaw.length > 250) {
      return { ok: false, error: `Remarks too long at row ${i + 1} (max 250 chars).` };
    }

    deduped.set(student_id, {
      student_id,
      theory_marks: is_absent ? 0 : theory,
      practical_marks: is_absent ? 0 : practical,
      is_absent,
      remarks: remarksRaw || null,
    });
  }

  return {
    ok: true,
    data: {
      exam_schedule_id,
      records: Array.from(deduped.values()),
    },
  };
}
