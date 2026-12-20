import {
  isConcessionType,
  isFeeFrequency,
  type ConcessionType,
  type FeeFrequency,
} from "@/types/fees";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function validateFeeHeadCreate(raw: unknown): Result<{
  name: string;
  code: string | null;
  is_optional: boolean;
  is_active: boolean;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const name = String(body.name ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "Fee head name must be 2-80 characters." };
  }
  const code = String(body.code ?? "").trim().toUpperCase() || null;
  if (code && code.length > 20) {
    return { ok: false, error: "Code must be 20 characters or fewer." };
  }
  return {
    ok: true,
    data: {
      name,
      code,
      is_optional: Boolean(body.is_optional),
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
    },
  };
}

export function validateFeeHeadPatch(raw: unknown): Result<{
  name?: string;
  code?: string | null;
  is_optional?: boolean;
  is_active?: boolean;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const updates: {
    name?: string;
    code?: string | null;
    is_optional?: boolean;
    is_active?: boolean;
  } = {};

  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 80) {
      return { ok: false, error: "Fee head name must be 2-80 characters." };
    }
    updates.name = name;
  }
  if ("code" in body) {
    const code = String(body.code ?? "").trim().toUpperCase() || null;
    if (code && code.length > 20) {
      return { ok: false, error: "Code must be 20 characters or fewer." };
    }
    updates.code = code;
  }
  if ("is_optional" in body && body.is_optional !== undefined) {
    updates.is_optional = Boolean(body.is_optional);
  }
  if ("is_active" in body && body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }
  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No valid fields provided." };
  }
  return { ok: true, data: updates };
}

export function validateFeeStructureUpsert(raw: unknown): Result<{
  academic_session_id?: string;
  class_id: string;
  fee_head_id: string;
  amount: number;
  frequency: FeeFrequency;
  due_day: number;
  is_active: boolean;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const class_id = String(body.class_id ?? "").trim();
  const fee_head_id = String(body.fee_head_id ?? "").trim();
  const sessionRaw = String(body.academic_session_id ?? "").trim();

  if (!isValidUuid(class_id)) {
    return { ok: false, error: "Please select a valid class." };
  }
  if (!isValidUuid(fee_head_id)) {
    return { ok: false, error: "Please select a valid fee head." };
  }
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic_session_id." };
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) {
    return { ok: false, error: "Amount must be a non-negative number." };
  }

  const frequency = body.frequency ?? "monthly";
  if (!isFeeFrequency(frequency)) {
    return {
      ok: false,
      error:
        "Frequency must be one of: monthly, quarterly, half_yearly, annual, one_time.",
    };
  }

  const due_day = body.due_day === undefined ? 10 : Number(body.due_day);
  if (!Number.isInteger(due_day) || due_day < 1 || due_day > 31) {
    return { ok: false, error: "Due day must be between 1 and 31." };
  }

  return {
    ok: true,
    data: {
      ...(sessionRaw ? { academic_session_id: sessionRaw } : {}),
      class_id,
      fee_head_id,
      amount: Math.round(amount * 100) / 100,
      frequency,
      due_day,
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
    },
  };
}

export function validateConcessionCreate(raw: unknown): Result<{
  academic_session_id?: string;
  student_id: string;
  fee_head_id: string | null;
  concession_type: ConcessionType;
  value: number;
  reason: string;
  is_active: boolean;
  applyToUnpaidDues: boolean;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const student_id = String(body.student_id ?? "").trim();
  const headRaw = String(body.fee_head_id ?? "").trim();
  const sessionRaw = String(body.academic_session_id ?? "").trim();

  if (!isValidUuid(student_id)) {
    return { ok: false, error: "Please select a valid student." };
  }
  if (headRaw && !isValidUuid(headRaw)) {
    return { ok: false, error: "Invalid fee_head_id." };
  }
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic_session_id." };
  }

  const concession_type = body.concession_type;
  if (!isConcessionType(concession_type)) {
    return {
      ok: false,
      error: "Concession type must be 'fixed' or 'percentage'.",
    };
  }

  const value = Number(body.value);
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: "Concession value must be greater than 0." };
  }
  if (concession_type === "percentage" && value > 100) {
    return {
      ok: false,
      error: "Percentage concession cannot exceed 100%.",
    };
  }
  if (concession_type === "fixed" && value > 10_000_000) {
    return { ok: false, error: "Fixed concession value is too large." };
  }

  const reason = String(body.reason ?? "").trim();
  if (reason.length < 2 || reason.length > 160) {
    return { ok: false, error: "Reason must be 2-160 characters." };
  }

  return {
    ok: true,
    data: {
      ...(sessionRaw ? { academic_session_id: sessionRaw } : {}),
      student_id,
      fee_head_id: headRaw || null,
      concession_type,
      value: Math.round(value * 100) / 100,
      reason,
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
      applyToUnpaidDues: Boolean(body.applyToUnpaidDues),
    },
  };
}

export function validateCustomDueCreate(raw: unknown): Result<{
  academic_session_id?: string;
  student_id: string;
  fee_head_id: string;
  billing_period: string;
  due_date: string;
  base_amount: number;
  concession_amount: number;
  remarks: string | null;
}> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request payload." };
  }
  const body = raw as Record<string, unknown>;
  const student_id = String(body.student_id ?? "").trim();
  const fee_head_id = String(body.fee_head_id ?? "").trim();
  const sessionRaw = String(body.academic_session_id ?? "").trim();
  const billing_period = String(body.billing_period ?? "").trim();
  const due_date = String(body.due_date ?? "").trim();
  const base_amount = Number(body.base_amount);
  const concession_amount =
    body.concession_amount === undefined || body.concession_amount === ""
      ? 0
      : Number(body.concession_amount);
  const remarks = String(body.remarks ?? "").trim() || null;

  if (!isValidUuid(student_id)) {
    return { ok: false, error: "Please select a valid student." };
  }
  if (!isValidUuid(fee_head_id)) {
    return { ok: false, error: "Please select a valid fee head." };
  }
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return { ok: false, error: "Invalid academic_session_id." };
  }
  if (billing_period.length < 2 || billing_period.length > 40) {
    return {
      ok: false,
      error: "Billing period must be 2-40 characters (e.g. Apr 2026).",
    };
  }
  if (!isValidIsoDate(due_date)) {
    return { ok: false, error: "Due date must be a valid YYYY-MM-DD date." };
  }
  if (!Number.isFinite(base_amount) || base_amount <= 0 || base_amount > 10_000_000) {
    return { ok: false, error: "Base amount must be greater than 0." };
  }
  if (
    !Number.isFinite(concession_amount) ||
    concession_amount < 0 ||
    concession_amount > base_amount
  ) {
    return {
      ok: false,
      error: "Concession amount must be between 0 and base amount.",
    };
  }

  return {
    ok: true,
    data: {
      ...(sessionRaw ? { academic_session_id: sessionRaw } : {}),
      student_id,
      fee_head_id,
      billing_period,
      due_date,
      base_amount: Math.round(base_amount * 100) / 100,
      concession_amount: Math.round(concession_amount * 100) / 100,
      remarks,
    },
  };
}
