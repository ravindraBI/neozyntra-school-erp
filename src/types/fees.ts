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

export const PAYMENT_MODES = [
  "cash",
  "upi",
  "bank_transfer",
  "cheque",
  "card",
  "online",
] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export function isPaymentMode(value: unknown): value is PaymentMode {
  return (
    typeof value === "string" &&
    (PAYMENT_MODES as readonly string[]).includes(value)
  );
}

export interface FeeTransactionRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  family_id: string | null;
  receipt_no: string;
  payment_date: string;
  total_amount: number;
  payment_mode: PaymentMode | string;
  reference_no: string | null;
  remarks: string | null;
  collected_by: string | null;
  status: "completed" | "cancelled" | string;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancelled_reason: string | null;
  created_at: string;
}

export interface SiblingLedgerSummary {
  student_id: string;
  admission_no: string;
  full_name: string;
  class_label: string;
  pending_amount: number;
  is_current: boolean;
}

export interface StudentLedgerResponse {
  activeSessionId: string | null;
  activeSessionName: string | null;
  student: {
    id: string;
    admission_no: string;
    full_name: string;
    father_name: string;
    phone: string;
    status: string;
    family_id: string | null;
    family_code: string | null;
    class_id: string | null;
    class_name: string | null;
    class_section: string | null;
    roll_no: string | null;
  };
  dues: StudentFeeDueItem[];
  transactions: FeeTransactionRecord[];
  summary: {
    totalNet: number;
    totalPaid: number;
    totalPending: number;
  };
  familyLedger: {
    familyCode: string | null;
    combinedPending: number;
    siblings: SiblingLedgerSummary[];
  } | null;
}

export interface ReceiptListItem extends FeeTransactionRecord {
  student_name: string;
  admission_no: string;
  class_label: string;
  collector_name: string | null;
}

export interface ReceiptsListResponse {
  receipts: ReceiptListItem[];
  summary: {
    totalCollected: number;
    cashTotal: number;
    upiTotal: number;
    bankOtherTotal: number;
    cancelledCount: number;
  };
  activeSessionId: string | null;
  activeSessionName: string | null;
}

export interface ReceiptPrintResponse {
  school: {
    name: string;
    school_code: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
  };
  session: {
    id: string;
    name: string;
  } | null;
  student: {
    id: string;
    full_name: string;
    admission_no: string;
    father_name: string;
    phone: string;
    class_name: string | null;
    class_section: string | null;
    roll_no: string | null;
  };
  transaction: FeeTransactionRecord & {
    collector_name: string | null;
  };
  items: {
    id: string;
    due_id: string;
    fee_head_name: string;
    billing_period: string;
    allocated_amount: number;
  }[];
  remainingBalance: number;
}

export interface DefaulterItem {
  student_id: string;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  class_id: string | null;
  class_name: string;
  section: string;
  overdue_periods: string[];
  pending_amount: number;
  oldest_due_date: string;
  family_code: string | null;
}

export interface DefaultersListResponse {
  defaulters: DefaulterItem[];
  classes: { id: string; name: string; section: string }[];
  totalOverdueAmount: number;
  asOfDate: string;
  includeUpcoming: boolean;
  activeSessionId: string | null;
  activeSessionName: string | null;
}
