export interface FamilyChildSummary {
  id: string;
  admission_no: string;
  full_name: string;
  status: string;
  class_id: string | null;
  class_label: string;
  roll_no: string | null;
}

export interface FamilyDirectoryItem {
  id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  primary_phone: string;
  alt_phone: string | null;
  email: string | null;
  father_occupation: string | null;
  mother_occupation: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_relation: string | null;
  address: string | null;
  notes: string | null;
  children: FamilyChildSummary[];
  child_count: number;
  pending_dues: number | null;
}

export const NOTICE_AUDIENCES = ["all", "teachers", "class"] as const;
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];

export const NOTICE_PRIORITIES = ["normal", "important", "urgent"] as const;
export type NoticePriority = (typeof NOTICE_PRIORITIES)[number];

export interface NoticeItem {
  id: string;
  title: string;
  body: string;
  audience: NoticeAudience | string;
  class_id: string | null;
  class_label: string | null;
  priority: NoticePriority | string;
  is_pinned: boolean;
  ref_no?: string | null;
  expires_at?: string | null;
  created_at: string;
}

export const CALENDAR_EVENT_TYPES = [
  "holiday",
  "exam",
  "event",
  "ptm",
  "meeting",
  "vacation",
] as const;
export type CalendarEventType = (typeof CALENDAR_EVENT_TYPES)[number];

export interface CalendarEventItem {
  id: string;
  source: "calendar" | "exam";
  title: string;
  event_type: CalendarEventType | string;
  start_date: string;
  end_date: string;
  audience: string;
  description: string | null;
  editable: boolean;
}

export const LESSON_PLAN_TYPES = ["daily", "weekly"] as const;
export type LessonPlanType = (typeof LESSON_PLAN_TYPES)[number];

export const LESSON_PLAN_STATUSES = [
  "planned",
  "in_progress",
  "completed",
] as const;
export type LessonPlanStatus = (typeof LESSON_PLAN_STATUSES)[number];

export const LESSON_PLAN_REVIEW_STATUSES = [
  "pending",
  "approved",
  "needs_revision",
] as const;
export type LessonPlanReviewStatus =
  (typeof LESSON_PLAN_REVIEW_STATUSES)[number];

export interface LessonPlanItem {
  id: string;
  teacher_id: string;
  teacher_name: string;
  class_id: string;
  class_label: string;
  subject_id: string;
  subject_name: string;
  plan_type: LessonPlanType | string;
  start_date: string;
  end_date: string | null;
  title: string;
  objectives: string | null;
  status: LessonPlanStatus | string;
  review_status?: LessonPlanReviewStatus | string;
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  reviewer_remarks?: string | null;
  created_at: string;
  updated_at: string;
}

export const LOGBOOK_COMPLETION_STATUSES = [
  "completed",
  "partial",
  "pending",
] as const;
export type LogbookCompletionStatus =
  (typeof LOGBOOK_COMPLETION_STATUSES)[number];

export interface LogbookEntryItem {
  id: string;
  teacher_id: string;
  teacher_name: string;
  class_id: string;
  class_label: string;
  subject_id: string;
  subject_name: string;
  log_date: string;
  period_no: number | null;
  topic_taught: string;
  classwork: string | null;
  homework: string | null;
  completion_status: LogbookCompletionStatus | string;
  created_at: string;
}

export interface TeacherLogCompliance {
  teacher_id: string;
  full_name: string;
  emp_code: string | null;
  logged_count: number;
  has_logged: boolean;
}

export const PTM_SLOT_STATUSES = ["open", "closed", "completed"] as const;
export type PtmSlotStatus = (typeof PTM_SLOT_STATUSES)[number];

export const PTM_BOOKING_STATUSES = [
  "booked",
  "attended",
  "no_show",
  "cancelled",
] as const;
export type PtmBookingStatus = (typeof PTM_BOOKING_STATUSES)[number];

export interface PtmSlotItem {
  id: string;
  title: string;
  ptm_date: string;
  start_time: string;
  end_time: string;
  slot_duration_mins: number;
  class_id: string | null;
  class_label: string | null;
  teacher_id: string | null;
  teacher_name: string | null;
  room_no: string | null;
  status: PtmSlotStatus | string;
  total_capacity: number;
  booked_count: number;
  attended_count: number;
  no_show_count: number;
  created_at: string;
}

export interface PtmBookingItem {
  id: string;
  slot_id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  class_label: string;
  family_id: string | null;
  parent_name: string;
  parent_phone: string;
  time_label: string;
  discussion_notes: string | null;
  status: PtmBookingStatus | string;
  created_at: string;
}

export function formatTime12h(rawTime: string): string {
  const parts = rawTime.split(":");
  const h = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 0);
  if (Number.isNaN(h) || Number.isNaN(m)) return rawTime;
  const suffix = h >= 12 ? "PM" : "AM";
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hr12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function parseTimeToMinutes(rawTime: string): number {
  const parts = rawTime.split(":");
  const h = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 0);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesTo12h(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hr12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

/**
 * Generates clean sequential PTM slot labels like "09:00 AM - 09:10 AM".
 * Caps output at 120 slots to guard against accidental huge ranges.
 */
export function generatePtmTimeLabels(
  startTime: string,
  endTime: string,
  durationMins: number
): string[] {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  const step = Math.max(5, Math.min(120, Number(durationMins) || 10));
  if (end <= start) return [];
  const labels: string[] = [];
  for (let t = start; t + step <= end && labels.length < 120; t += step) {
    labels.push(`${formatMinutesTo12h(t)} - ${formatMinutesTo12h(t + step)}`);
  }
  return labels;
}

export function buildWhatsAppUrl(
  rawPhone: string | null | undefined,
  message: string
): string {
  const digits = (rawPhone ?? "").replace(/[^\d]/g, "");
  const tenDigit = digits.length >= 10 ? digits.slice(-10) : "";
  const encoded = encodeURIComponent(message);
  if (tenDigit.length === 10) {
    return `https://wa.me/91${tenDigit}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
