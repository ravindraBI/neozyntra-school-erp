export const FEE_FREQUENCIES = [
  "monthly",
  "quarterly",
  "half_yearly",
  "annual",
  "one_time",
] as const;
export type FeeFrequency = (typeof FEE_FREQUENCIES)[number];

export const CONCESSION_TYPES = ["fixed", "percentage"] as const;
export type ConcessionType = (typeof CONCESSION_TYPES)[number];

export const DUE_STATUSES = ["unpaid", "partial", "paid", "waived"] as const;
export type DueStatus = (typeof DUE_STATUSES)[number];

export interface FeeHeadRecord {
  id: string;
  school_id: string;
  name: string;
  code: string | null;
  is_optional: boolean;
  is_active: boolean;
  created_at: string;
}

export interface FeeStructureRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  class_id: string;
  fee_head_id: string;
  amount: number;
  frequency: FeeFrequency | string;
  due_day: number;
  is_active: boolean;
  created_at: string;
}

export interface FeeStructureItem extends FeeStructureRecord {
  class_name: string;
  class_section: string;
  fee_head_name: string;
  fee_head_code: string | null;
  fee_head_is_optional: boolean;
}

export interface FeeConcessionRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  fee_head_id: string | null;
  concession_type: ConcessionType | string;
  value: number;
  reason: string;
  approved_by: string | null;
  is_active: boolean;
  created_at: string;
}

export interface FeeConcessionItem extends FeeConcessionRecord {
  student_name: string;
  admission_no: string;
  class_label: string;
  fee_head_name: string | null;
}

export interface StudentFeeDueItem {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  fee_head_id: string;
  billing_period: string;
  due_date: string;
  base_amount: number;
  concession_amount: number;
  net_amount: number;
  paid_amount: number;
  balance_amount: number;
  status: DueStatus | string;
  remarks: string | null;
  created_at: string;
  updated_at: string;
  student_name: string;
  admission_no: string;
  class_id: string | null;
  class_label: string;
  fee_head_name: string;
}

export interface FeesSummaryStats {
  totalDues: number;
  pendingCount: number;
  unpaidCount: number;
  partialCount: number;
  paidCount: number;
  waivedCount: number;
  totalNetAmount: number;
  totalPaidAmount: number;
  totalPendingAmount: number;
}

export function isFeeFrequency(value: unknown): value is FeeFrequency {
  return (
    typeof value === "string" &&
    (FEE_FREQUENCIES as readonly string[]).includes(value)
  );
}

export function isConcessionType(value: unknown): value is ConcessionType {
  return (
    typeof value === "string" &&
    (CONCESSION_TYPES as readonly string[]).includes(value)
  );
}

export function isDueStatus(value: unknown): value is DueStatus {
  return (
    typeof value === "string" &&
    (DUE_STATUSES as readonly string[]).includes(value)
  );
}
