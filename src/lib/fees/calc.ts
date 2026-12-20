export interface ConcessionRule {
  fee_head_id: string | null;
  concession_type: string;
  value: number;
  is_active: boolean;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes total concession for a student's fee head due from active rules.
 * Always capped so 0 <= concession <= baseAmount.
 */
export function computeConcessionAmount(
  baseAmount: number,
  feeHeadId: string,
  concessions: ConcessionRule[]
): number {
  if (baseAmount <= 0 || concessions.length === 0) {
    return 0;
  }

  let total = 0;
  for (const rule of concessions) {
    if (!rule.is_active) continue;
    if (rule.fee_head_id !== null && rule.fee_head_id !== feeHeadId) {
      continue;
    }
    const val = Number(rule.value) || 0;
    if (val <= 0) continue;

    if (rule.concession_type === "percentage") {
      total += roundCurrency((baseAmount * val) / 100);
    } else if (rule.concession_type === "fixed") {
      total += val;
    }
  }

  return Math.min(roundCurrency(baseAmount), Math.max(0, roundCurrency(total)));
}

/**
 * Formats numbers in Indian Rupee format (e.g. ₹12,500 or ₹12,500.50).
 */
export function formatINR(amount: number | string | null | undefined): string {
  const numeric = Number(amount ?? 0);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const hasDecimals = Math.abs(safe - Math.round(safe)) > 0.004;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(safe);
}

export function formatFrequencyLabel(freq: string): string {
  switch (freq) {
    case "monthly":
      return "Monthly";
    case "quarterly":
      return "Quarterly";
    case "half_yearly":
      return "Half-Yearly";
    case "annual":
      return "Annual";
    case "one_time":
      return "One-Time";
    default:
      return freq;
  }
}

export const COMMON_FEE_HEADS = [
  { name: "Tuition Fee", code: "TUI", is_optional: false },
  { name: "Admission Fee", code: "ADM", is_optional: false },
  { name: "Exam Fee", code: "EXM", is_optional: false },
  { name: "Annual Charges", code: "ANN", is_optional: false },
  { name: "Transport Fee", code: "TRN", is_optional: true },
  { name: "Previous Session Arrears", code: "ARR", is_optional: true },
] as const;

export const BILLING_PERIOD_PRESETS = [
  "Apr 2026",
  "May 2026",
  "Jun 2026",
  "Jul 2026",
  "Aug 2026",
  "Sep 2026",
  "Oct 2026",
  "Nov 2026",
  "Dec 2026",
  "Jan 2027",
  "Feb 2027",
  "Mar 2027",
  "Q1 2026-27",
  "Q2 2026-27",
  "Q3 2026-27",
  "Q4 2026-27",
  "Annual 2026-27",
] as const;
