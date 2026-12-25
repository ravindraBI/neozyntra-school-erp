import { roundCurrency } from "@/lib/fees/calc";
import {
  isSinglePaymentMode,
  type FamilyLedgerStatus,
  type FeePolicyConfig,
  type FeeRefundAllocationLog,
  type PaymentMode,
} from "@/types/fees";

/**
 * Normalizes a physical slip number (e.g., " e2429 " -> "E2429").
 */
export function normalizePhysicalSlipNo(value: unknown): string | null {
  const cleaned = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  return cleaned.length > 0 ? cleaned.slice(0, 40) : null;
}

/**
 * Extracts alpha prefix + numeric sequence from a physical slip string.
 * e.g. "E2429" -> { prefix: "E", number: 2429 }, "0152" -> { prefix: "", number: 152 }
 */
export function parsePhysicalSlipSequence(
  raw: string | null | undefined
): { prefix: string; number: number; normalized: string; padLength: number } | null {
  const normalized = normalizePhysicalSlipNo(raw);
  if (!normalized) return null;
  const match = normalized.match(/^([A-Z_-]*?)(\d+)$/);
  if (!match) return null;
  const prefix = match[1] ?? "";
  const digits = match[2];
  const number = Number.parseInt(digits, 10);
  if (!Number.isFinite(number) || number < 0) return null;
  return { prefix, number, normalized, padLength: digits.length };
}

/**
 * Returns a sortable numeric rank for Indian school grade labels (lower = younger).
 * Uses `classes.display_order` when meaningful, falling back to label inference.
 */
export function getClassGradeRank(
  className: string,
  displayOrder: number
): number {
  const lower = className.toLowerCase().trim();
  if (/pre[\s-]*nur|play/.test(lower)) return -4;
  if (/nurs/.test(lower)) return -3;
  if (/\b(lkg|kg[\s-]*1|jr\.?\s*kg)\b/.test(lower)) return -2;
  if (/\b(ukg|kg[\s-]*2|sr\.?\s*kg)\b/.test(lower)) return -1;
  if (/\bkg\b/.test(lower)) return -2;

  const numMatch = lower.match(/(?:class\s*)?(\d{1,2})/);
  if (numMatch) {
    const n = Number.parseInt(numMatch[1], 10);
    if (n >= 1 && n <= 12) return n;
  }
  if (/xii\b/.test(lower)) return 12;
  if (/xi\b/.test(lower)) return 11;
  if (/\bx\b/.test(lower)) return 10;
  if (/ix\b/.test(lower)) return 9;
  if (/viii\b/.test(lower)) return 8;
  if (/vii\b/.test(lower)) return 7;
  if (/\bvi\b/.test(lower)) return 6;
  if (/\biv\b/.test(lower)) return 4;
  if (/\bv\b/.test(lower)) return 5;
  if (/iii\b/.test(lower)) return 3;
  if (/\bii\b/.test(lower)) return 2;
  if (/\bi\b/.test(lower)) return 1;

  return Number.isFinite(displayOrder) && displayOrder > 0
    ? 100 + displayOrder
    : 999;
}

export function isTuitionFeeHead(
  name: string | null | undefined,
  code: string | null | undefined
): boolean {
  const c = String(code ?? "").trim().toUpperCase();
  if (c === "TUI" || c === "TUITION") return true;
  const n = String(name ?? "").toLowerCase();
  return n.includes("tuition") || n.includes("tution");
}

/**
 * Determines which child receives the 100% smallest-grade tuition waiver
 * when `feeConfig.autoWaiveThirdChild` is enabled and family has >= 3 active kids.
 */
export function pickThirdChildWaiverTarget<
  T extends {
    student_id: string;
    class_name: string;
    display_order: number;
    tuition_total: number;
    dues_total: number;
  },
>(activeKids: T[], policy: FeePolicyConfig): T | null {
  if (!policy.autoWaiveThirdChild || activeKids.length < 3) return null;
  const sorted = [...activeKids].sort((a, b) => {
    const ra = getClassGradeRank(a.class_name, a.display_order);
    const rb = getClassGradeRank(b.class_name, b.display_order);
    if (ra !== rb) return ra - rb;
    const ta = a.tuition_total > 0 ? a.tuition_total : a.dues_total;
    const tb = b.tuition_total > 0 ? b.tuition_total : b.dues_total;
    if (ta !== tb) return ta - tb;
    return a.student_id.localeCompare(b.student_id);
  });
  return sorted[0] ?? null;
}

export function computeFamilyFeeStatus(
  netPayable: number,
  totalPaid: number,
  totalPending: number,
  roundingTolerance: number
): FamilyLedgerStatus {
  const tol = Math.max(0, Number(roundingTolerance) || 0);
  if (netPayable <= tol || totalPending <= tol) return "Cleared";
  if (totalPaid > 0) return "Partial";
  return "Pending";
}

/**
 * Validates and resolves exact cash_amount + online_amount totals for EOD consistency.
 */
export function resolvePaymentSplit(input: {
  paymentMode: PaymentMode;
  totalAmount?: number;
  cashAmount?: number;
  onlineAmount?: number;
}):
  | {
      ok: true;
      data: {
        paymentMode: PaymentMode;
        totalAmount: number;
        cashAmount: number;
        onlineAmount: number;
      };
    }
  | { ok: false; error: string } {
  const mode = input.paymentMode;
  const cashRaw = roundCurrency(Number(input.cashAmount ?? 0));
  const onlineRaw = roundCurrency(Number(input.onlineAmount ?? 0));
  const totalRaw = roundCurrency(Number(input.totalAmount ?? 0));

  if (!Number.isFinite(cashRaw) || cashRaw < 0) {
    return { ok: false, error: "Cash amount cannot be negative." };
  }
  if (!Number.isFinite(onlineRaw) || onlineRaw < 0) {
    return { ok: false, error: "Online amount cannot be negative." };
  }

  if (mode === "split") {
    const splitSum = roundCurrency(cashRaw + onlineRaw);
    if (splitSum <= 0) {
      return {
        ok: false,
        error: "Enter cash and/or online amounts totaling greater than ₹0.",
      };
    }
    if (cashRaw <= 0 || onlineRaw <= 0) {
      return {
        ok: false,
        error:
          "Split mode requires both Cash and Online amounts to be greater than ₹0.",
      };
    }
    if (totalRaw > 0 && Math.abs(splitSum - totalRaw) > 0.01) {
      return {
        ok: false,
        error: `Cash (₹${cashRaw}) + Online (₹${onlineRaw}) = ₹${splitSum} must equal total payment (₹${totalRaw}).`,
      };
    }
    return {
      ok: true,
      data: {
        paymentMode: "split",
        totalAmount: splitSum,
        cashAmount: cashRaw,
        onlineAmount: onlineRaw,
      },
    };
  }

  if (!isSinglePaymentMode(mode)) {
    return { ok: false, error: `Unsupported payment mode: ${mode}.` };
  }

  const effectiveTotal =
    totalRaw > 0 ? totalRaw : roundCurrency(cashRaw + onlineRaw);
  if (!Number.isFinite(effectiveTotal) || effectiveTotal <= 0) {
    return { ok: false, error: "Payment amount must be greater than ₹0." };
  }

  if (mode === "cash") {
    return {
      ok: true,
      data: {
        paymentMode: "cash",
        totalAmount: effectiveTotal,
        cashAmount: effectiveTotal,
        onlineAmount: 0,
      },
    };
  }

  return {
    ok: true,
    data: {
      paymentMode: mode,
      totalAmount: effectiveTotal,
      cashAmount: 0,
      onlineAmount: effectiveTotal,
    },
  };
}

export interface FifoPendingDueInput {
  due_id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  scholar_no?: string | null;
  class_name: string;
  class_label: string;
  display_order: number;
  fee_head_name: string;
  billing_period: string;
  due_date: string;
  created_at?: string;
  balance_amount: number;
  is_waived_by_policy?: boolean;
}

export interface FifoAllocationPreviewResult {
  allocatableAmount: number;
  oldArrearsAllocated: number;
  currentDuesAllocated: number;
  unallocatedAmount: number;
  itemAllocations: {
    due_id: string;
    student_id: string;
    student_name: string;
    admission_no: string;
    scholar_no: string | null;
    class_label: string;
    fee_head_name: string;
    billing_period: string;
    allocated_amount: number;
  }[];
}

/**
 * Pure FIFO allocator used identically in BOTH the server API and client live preview:
 *   1. Clears family Old Arrears first
 *   2. Clears remaining across pending dues (priority sibling first if selected,
 *      then oldest due_date, then lowest grade, then created_at)
 */
export function computeFifoAllocation(params: {
  amountForFees: number;
  oldArrearsPending: number;
  pendingDues: FifoPendingDueInput[];
  priorityStudentId?: string | null;
}): FifoAllocationPreviewResult {
  const allocatable = Math.max(0, roundCurrency(params.amountForFees));
  const oldPending = Math.max(0, roundCurrency(params.oldArrearsPending));
  const oldArrearsAllocated = roundCurrency(Math.min(oldPending, allocatable));
  let remaining = roundCurrency(allocatable - oldArrearsAllocated);

  const eligible = params.pendingDues
    .filter((d) => !d.is_waived_by_policy && d.balance_amount > 0.004)
    .sort((a, b) => {
      if (params.priorityStudentId) {
        const aPri = a.student_id === params.priorityStudentId ? 0 : 1;
        const bPri = b.student_id === params.priorityStudentId ? 0 : 1;
        if (aPri !== bPri) return aPri - bPri;
      }
      if (a.due_date !== b.due_date) {
        return a.due_date.localeCompare(b.due_date);
      }
      const ra = getClassGradeRank(a.class_name, a.display_order);
      const rb = getClassGradeRank(b.class_name, b.display_order);
      if (ra !== rb) return ra - rb;
      return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
    });

  const itemAllocations: FifoAllocationPreviewResult["itemAllocations"] = [];
  let currentDuesAllocated = 0;

  for (const due of eligible) {
    if (remaining <= 0.004) break;
    const take = roundCurrency(Math.min(remaining, due.balance_amount));
    if (take <= 0) continue;
    itemAllocations.push({
      due_id: due.due_id,
      student_id: due.student_id,
      student_name: due.student_name,
      admission_no: due.admission_no,
      scholar_no: due.scholar_no ?? null,
      class_label: due.class_label,
      fee_head_name: due.fee_head_name,
      billing_period: due.billing_period,
      allocated_amount: take,
    });
    currentDuesAllocated = roundCurrency(currentDuesAllocated + take);
    remaining = roundCurrency(Math.max(0, remaining - take));
  }

  return {
    allocatableAmount: allocatable,
    oldArrearsAllocated,
    currentDuesAllocated,
    unallocatedAmount: remaining,
    itemAllocations,
  };
}

/**
 * Returns remaining (un-reversed) amounts from a transaction, accounting for any prior partial refunds.
 */
export function getRemainingReversibleBreakdown(params: {
  oldArrearsPaid: number;
  currentFeePaid: number;
  items: { due_id: string; allocated_amount: number }[];
  priorRefundLogs: FeeRefundAllocationLog[];
}): {
  remainingOldArrears: number;
  remainingItems: { due_id: string; remaining: number }[];
} {
  let reversedOld = 0;
  const reversedByDue = new Map<string, number>();

  for (const log of params.priorRefundLogs) {
    reversedOld = roundCurrency(reversedOld + Number(log.old_arrears_reversed || 0));
    for (const it of log.items_reversed ?? []) {
      reversedByDue.set(
        it.due_id,
        roundCurrency((reversedByDue.get(it.due_id) ?? 0) + Number(it.amount || 0))
      );
    }
  }

  const remainingOldArrears = Math.max(
    0,
    roundCurrency(params.oldArrearsPaid - reversedOld)
  );
  const remainingItems = params.items
    .map((it) => ({
      due_id: it.due_id,
      remaining: Math.max(
        0,
        roundCurrency(it.allocated_amount - (reversedByDue.get(it.due_id) ?? 0))
      ),
    }))
    .filter((it) => it.remaining > 0.004);

  return { remainingOldArrears, remainingItems };
}
