import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function normalizeSqlTime(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = String(raw ?? "").trim();
  const match = trimmed.match(TIME_RE);
  if (!match) {
    return {
      ok: false,
      error: `Invalid time "${trimmed}". Use HH:MM format (24-hour).`,
    };
  }
  const sec = match[3] ?? "00";
  return { ok: true, value: `${match[1]}:${match[2]}:${sec}` };
}

export function validatePeriodPayload(
  raw: unknown
): ValidationResult<{
  wing: string;
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
  is_active: boolean;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;

  const wing = String(body.wing ?? "All").trim() || "All";
  if (wing.length > 40) {
    return { ok: false, error: "Wing must be 40 characters or fewer." };
  }

  const periodNumber = Number(body.period_number);
  if (!Number.isInteger(periodNumber) || periodNumber < 0 || periodNumber > 30) {
    return {
      ok: false,
      error: "Period number must be a whole number between 0 and 30.",
    };
  }

  const name = String(body.name ?? "").trim();
  if (name.length < 1 || name.length > 60) {
    return { ok: false, error: "Period name must be between 1 and 60 characters." };
  }

  const startRes = normalizeSqlTime(body.start_time);
  if (!startRes.ok) return { ok: false, error: `Start time: ${startRes.error}` };

  const endRes = normalizeSqlTime(body.end_time);
  if (!endRes.ok) return { ok: false, error: `End time: ${endRes.error}` };

  if (endRes.value <= startRes.value) {
    return { ok: false, error: "End time must be later than start time." };
  }

  const is_break = Boolean(body.is_break);
  const is_active = body.is_active === undefined ? true : Boolean(body.is_active);

  return {
    ok: true,
    data: {
      wing,
      period_number: periodNumber,
      name,
      start_time: startRes.value,
      end_time: endRes.value,
      is_break,
      is_active,
    },
  };
}

export function validateTimetablePayload(
  raw: unknown
): ValidationResult<{
  academic_session_id: string | null;
  day_of_week: number;
  period_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string;
  room_no: string | null;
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

  const dayOfWeek = Number(body.day_of_week);
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 6) {
    return { ok: false, error: "day_of_week must be an integer between 1 (Mon) and 6 (Sat)." };
  }

  const periodId = String(body.period_id ?? "").trim();
  const classId = String(body.class_id ?? "").trim();
  const subjectId = String(body.subject_id ?? "").trim();
  const teacherId = String(body.teacher_id ?? "").trim();

  if (!isValidUuid(periodId)) return { ok: false, error: "Valid period_id is required." };
  if (!isValidUuid(classId)) return { ok: false, error: "Valid class_id is required." };
  if (!isValidUuid(subjectId)) return { ok: false, error: "Valid subject_id is required." };
  if (!isValidUuid(teacherId)) return { ok: false, error: "Valid teacher_id is required." };

  const roomRaw =
    body.room_no !== null && body.room_no !== undefined
      ? String(body.room_no).trim()
      : "";
  if (roomRaw.length > 40) {
    return { ok: false, error: "Room number must be 40 characters or fewer." };
  }

  return {
    ok: true,
    data: {
      academic_session_id: sessionRaw || null,
      day_of_week: dayOfWeek,
      period_id: periodId,
      class_id: classId,
      subject_id: subjectId,
      teacher_id: teacherId,
      room_no: roomRaw || null,
    },
  };
}

export function validateCopyDayPayload(
  raw: unknown
): ValidationResult<{
  academic_session_id: string | null;
  sourceDay: number;
  targetDays: number[];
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

  const sourceDay = Number(body.sourceDay);
  if (!Number.isInteger(sourceDay) || sourceDay < 1 || sourceDay > 6) {
    return { ok: false, error: "sourceDay must be between 1 (Mon) and 6 (Sat)." };
  }

  if (!Array.isArray(body.targetDays)) {
    return { ok: false, error: "targetDays must be an array of day numbers." };
  }

  const targets = Array.from(
    new Set(
      body.targetDays
        .map((v) => Number(v))
        .filter((d) => Number.isInteger(d) && d >= 1 && d <= 6 && d !== sourceDay)
    )
  ).sort((a, b) => a - b);

  if (targets.length === 0) {
    return { ok: false, error: "Select at least one target day different from the source day." };
  }

  return {
    ok: true,
    data: {
      academic_session_id: sessionRaw || null,
      sourceDay,
      targetDays: targets,
    },
  };
}

export function validateSubstitutionPayload(
  raw: unknown
): ValidationResult<{
  academic_session_id: string | null;
  substitution_date: string;
  period_id: string;
  class_id: string;
  timetable_entry_id: string | null;
  original_teacher_id: string | null;
  substitute_teacher_id: string;
  subject_id: string | null;
  reason: string | null;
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

  const substitutionDate = String(body.substitution_date ?? "").trim();
  if (!isValidIsoDate(substitutionDate)) {
    return { ok: false, error: "substitution_date must be a valid YYYY-MM-DD date." };
  }

  const periodId = String(body.period_id ?? "").trim();
  const classId = String(body.class_id ?? "").trim();
  const substituteTeacherId = String(body.substitute_teacher_id ?? "").trim();

  if (!isValidUuid(periodId)) return { ok: false, error: "Valid period_id is required." };
  if (!isValidUuid(classId)) return { ok: false, error: "Valid class_id is required." };
  if (!isValidUuid(substituteTeacherId)) {
    return { ok: false, error: "Valid substitute_teacher_id is required." };
  }

  const entryRaw = body.timetable_entry_id
    ? String(body.timetable_entry_id).trim()
    : "";
  if (entryRaw && !isValidUuid(entryRaw)) {
    return { ok: false, error: "Invalid timetable_entry_id." };
  }

  const origRaw = body.original_teacher_id
    ? String(body.original_teacher_id).trim()
    : "";
  if (origRaw && !isValidUuid(origRaw)) {
    return { ok: false, error: "Invalid original_teacher_id." };
  }

  const subjRaw = body.subject_id ? String(body.subject_id).trim() : "";
  if (subjRaw && !isValidUuid(subjRaw)) {
    return { ok: false, error: "Invalid subject_id." };
  }

  const reasonRaw =
    body.reason !== null && body.reason !== undefined
      ? String(body.reason).trim()
      : "";
  if (reasonRaw.length > 250) {
    return { ok: false, error: "Reason must be 250 characters or fewer." };
  }

  return {
    ok: true,
    data: {
      academic_session_id: sessionRaw || null,
      substitution_date: substitutionDate,
      period_id: periodId,
      class_id: classId,
      timetable_entry_id: entryRaw || null,
      original_teacher_id: origRaw || null,
      substitute_teacher_id: substituteTeacherId,
      subject_id: subjRaw || null,
      reason: reasonRaw || null,
    },
  };
}
