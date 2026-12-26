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
  "split",
] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const SINGLE_PAYMENT_MODES = [
  "cash",
  "upi",
  "bank_transfer",
  "cheque",
  "card",
  "online",
] as const;
export type SinglePaymentMode = (typeof SINGLE_PAYMENT_MODES)[number];

export function isPaymentMode(value: unknown): value is PaymentMode {
  return (
    typeof value === "string" &&
    (PAYMENT_MODES as readonly string[]).includes(value)
  );
}

export function isSinglePaymentMode(value: unknown): value is SinglePaymentMode {
  return (
    typeof value === "string" &&
    (SINGLE_PAYMENT_MODES as readonly string[]).includes(value)
  );
}

export interface FeePolicyConfig {
  autoWaiveThirdChild: boolean;
  roundingTolerance: number;
  requirePhysicalSlipNo: boolean;
  defaultLateFee: number;
}

export const DEFAULT_FEE_POLICY_CONFIG: FeePolicyConfig = {
  autoWaiveThirdChild: false,
  roundingTolerance: 0.5,
  requirePhysicalSlipNo: false,
  defaultLateFee: 0,
};

export function normalizeFeePolicyConfig(raw: unknown): FeePolicyConfig {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawTolerance = Number(src.roundingTolerance);
  const roundingTolerance = Number.isFinite(rawTolerance)
    ? Math.min(100, Math.max(0, Math.round(rawTolerance * 100) / 100))
    : DEFAULT_FEE_POLICY_CONFIG.roundingTolerance;

  const rawLateFee = Number(src.defaultLateFee);
  const defaultLateFee = Number.isFinite(rawLateFee)
    ? Math.min(50_000, Math.max(0, Math.round(rawLateFee * 100) / 100))
    : DEFAULT_FEE_POLICY_CONFIG.defaultLateFee;

  return {
    autoWaiveThirdChild: Boolean(src.autoWaiveThirdChild),
    roundingTolerance,
    requirePhysicalSlipNo: Boolean(src.requirePhysicalSlipNo),
    defaultLateFee,
  };
}

export interface FeeAllocationItemBreakdown {
  due_id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  scholar_no?: string | null;
  class_label: string;
  fee_head_name: string;
  billing_period: string;
  allocated_amount: number;
  previous_paid?: number;
  new_paid?: number;
  new_status?: string;
}

export interface FeeRefundAllocationLog {
  refund_id?: string;
  amount: number;
  refund_mode: string;
  old_arrears_reversed: number;
  current_fee_reversed: number;
  items_reversed: { due_id: string; amount: number }[];
  created_at: string;
}

export interface FeeAllocationBreakdown {
  type?: "single" | "family_fifo";
  old_arrears_paid?: number;
  current_fee_paid?: number;
  late_fee?: number;
  gst_amount?: number;
  unallocated_amount?: number;
  family_concession_applied?: number;
  installment_label?: string | null;
  items?: FeeAllocationItemBreakdown[];
  refunds?: FeeRefundAllocationLog[];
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
  status: "completed" | "cancelled" | "partially_refunded" | "refunded" | string;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancelled_reason: string | null;
  created_at: string;
  cash_amount?: number;
  online_amount?: number;
  late_fee?: number;
  gst_amount?: number;
  old_arrears_paid?: number;
  current_fee_paid?: number;
  physical_slip_no?: string | null;
  installment_label?: string | null;
  refunded_amount?: number;
  allocation_breakdown?: FeeAllocationBreakdown | null;
}

export interface FeeRefundRecord {
  id: string;
  school_id: string;
  transaction_id: string;
  family_id: string | null;
  student_id: string | null;
  refund_amount: number;
  refund_mode: string;
  reference_no: string | null;
  reason: string;
  refunded_by: string | null;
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
  family_code?: string | null;
  father_name?: string | null;
  phone?: string | null;
}

export interface ReceiptsListResponse {
  receipts: ReceiptListItem[];
  summary: {
    totalCollected: number;
    grossCollected?: number;
    cashTotal: number;
    upiTotal: number;
    bankOtherTotal: number;
    onlineTotal?: number;
    splitCount?: number;
    refundedTotal?: number;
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
    tagline?: string | null;
    principal_signature_url?: string | null;
    school_stamp_url?: string | null;
  };
  session: {
    id: string;
    name: string;
  } | null;
  student: {
    id: string;
    full_name: string;
    admission_no: string;
    scholar_no?: string | null;
    father_name: string;
    phone: string;
    class_name: string | null;
    class_section: string | null;
    roll_no: string | null;
  };
  family?: {
    id: string;
    family_code: string;
    father_name: string;
    mother_name: string | null;
    primary_phone: string;
    whatsapp_number: string | null;
    village: string | null;
    address: string | null;
    old_fees_arrears: number;
    old_arrears_paid: number;
    concession_amount: number;
    siblings: {
      student_id: string;
      full_name: string;
      admission_no: string;
      scholar_no: string | null;
      class_label: string;
    }[];
  } | null;
  transaction: FeeTransactionRecord & {
    collector_name: string | null;
  };
  items: {
    id: string;
    due_id: string;
    student_id?: string;
    student_name?: string;
    admission_no?: string;
    class_label?: string;
    fee_head_name: string;
    billing_period: string;
    allocated_amount: number;
  }[];
  refunds?: (FeeRefundRecord & { refunded_by_name?: string | null })[];
  remainingBalance: number;
  oldArrearsRemaining?: number;
  currentDuesRemaining?: number;
}

export type FamilyLedgerStatus = "Cleared" | "Partial" | "Pending";

export interface FamilySiblingDueDetail {
  student_id: string;
  full_name: string;
  admission_no: string;
  scholar_no: string | null;
  class_id: string | null;
  class_name: string;
  class_section: string;
  class_label: string;
  display_order: number;
  dues_total: number;
  paid_total: number;
  waived_amount: number;
  pending_due: number;
  is_third_child_waived: boolean;
  pending_items: {
    due_id: string;
    fee_head_id: string;
    fee_head_name: string;
    fee_head_code: string | null;
    billing_period: string;
    due_date: string;
    net_amount: number;
    paid_amount: number;
    balance_amount: number;
    is_waived_by_policy: boolean;
  }[];
}

export interface FamilyLedgerItem {
  family_id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  primary_phone: string;
  whatsapp_number: string | null;
  village: string | null;
  address: string | null;
  annual_income: number | null;
  old_fees_arrears: number;
  old_arrears_paid: number;
  old_arrears_pending: number;
  concession_amount: number;
  concession_reason: string | null;
  auto_waiver_amount: number;
  waived_student_id: string | null;
  siblings: FamilySiblingDueDetail[];
  siblings_count: number;
  current_dues_total: number;
  current_paid_total: number;
  current_pending_total: number;
  net_payable: number;
  total_paid: number;
  cash_paid: number;
  online_paid: number;
  total_pending: number;
  paid_pct: number;
  receipt_count: number;
  last_payment_date: string | null;
  status: FamilyLedgerStatus;
  portal_enabled?: boolean;
  portal_has_pin?: boolean;
  portal_last_login?: string | null;
}

export interface FamilyLedgerKpis {
  totalFamilies: number;
  totalExpected: number;
  oldArrearsPending: number;
  oldArrearsTotal: number;
  oldArrearsPaidTotal: number;
  currentDuesTotal: number;
  currentCollected: number;
  totalCollected: number;
  totalConcessions: number;
  totalAutoWaivers: number;
  netPending: number;
  clearedCount: number;
  partialCount: number;
  pendingCount: number;
}

export interface FamilyLedgerResponse {
  families: FamilyLedgerItem[];
  kpis: FamilyLedgerKpis;
  feeConfig: FeePolicyConfig;
  classes: { id: string; name: string; section: string; display_order: number }[];
  villages: string[];
  activeSessionId: string | null;
  activeSessionName: string | null;
}

export interface MissingSlipItem {
  slipNo: string;
  prefix: string;
  number: number;
}

export interface CancelledSlipItem {
  slipNo: string;
  receiptNo: string;
  paymentDate: string;
  reason: string | null;
}

export interface EodReceiptRow {
  id: string;
  receipt_no: string;
  physical_slip_no: string | null;
  payment_date: string;
  family_id: string | null;
  family_code: string | null;
  party_name: string;
  class_label: string;
  payment_mode: string;
  cash_amount: number;
  online_amount: number;
  late_fee: number;
  gst_amount: number;
  old_arrears_paid: number;
  current_fee_paid: number;
  total_amount: number;
  refunded_amount: number;
  reference_no: string | null;
  status: string;
  collector_name: string | null;
}

export interface EodRefundRow {
  id: string;
  transaction_id: string;
  receipt_no: string;
  party_name: string;
  refund_amount: number;
  refund_mode: string;
  reference_no: string | null;
  reason: string;
  refunded_by_name: string | null;
  created_at: string;
}

export interface EodAnalyticsResponse {
  dateFrom: string;
  dateTo: string;
  activeSessionId: string | null;
  activeSessionName: string | null;
  eod: {
    receiptCount: number;
    validReceiptCount: number;
    splitCount: number;
    cancelledCount: number;
    refundCount: number;
    cashCollected: number;
    onlineCollected: number;
    grossCollected: number;
    lateFeeTotal: number;
    gstTotal: number;
    oldArrearsCleared: number;
    currentFeeCleared: number;
    refundsIssued: number;
    cashRefunds: number;
    onlineRefunds: number;
    netCollected: number;
    netCashInHand: number;
    netOnline: number;
    firstSlip: string | null;
    lastSlip: string | null;
    receipts: EodReceiptRow[];
    refunds: EodRefundRow[];
  };
  slipAudit: {
    availablePrefixes: string[];
    selectedPrefix: string;
    rangeStart: number | null;
    rangeEnd: number | null;
    usedCount: number;
    missingSlips: MissingSlipItem[];
    missingTotalCount: number;
    cancelledSlips: CancelledSlipItem[];
    duplicateSlips: { slipNo: string; count: number; receiptNos: string[] }[];
  };
  pivots: {
    byClass: {
      classId: string;
      classLabel: string;
      studentCount: number;
      expected: number;
      collected: number;
      pending: number;
      recoveryPct: number;
    }[];
    byVillage: {
      village: string;
      familyCount: number;
      expected: number;
      collected: number;
      pending: number;
      recoveryPct: number;
    }[];
    byMonth: {
      month: string;
      label: string;
      receiptCount: number;
      cash: number;
      online: number;
      refunds: number;
      netTotal: number;
    }[];
  };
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
