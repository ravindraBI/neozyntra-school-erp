/**
 * Pure, testable reconciliation helpers for:
 * 1. Student & enrollment counts across Dashboard, Classes & Sections, and Capacity Heatmap
 * 2. Pending fee figures across Dashboard, Fees Header, and Family Ledger
 */

export function roundCurrency2(amount: number): number {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

export interface ReconcileEnrollmentRow {
  student_id: string;
  class_id: string;
  enrollment_status?: string | null;
}

export interface ReconcileStudentRow {
  id: string;
  status: string;
  family_id?: string | null;
}

/**
 * Counts active enrollments belonging strictly to active students per class.
 * Shared single-source-of-truth definition across Dashboard, Classes & Sections,
 * Attendance Summary, and Capacity Heatmap so counts agree beyond 1,000 rows.
 */
export function computeActiveClassEnrollmentCounts(
  students: readonly ReconcileStudentRow[],
  enrollments: readonly ReconcileEnrollmentRow[]
): {
  activeStudentIds: Set<string>;
  countByClass: Map<string, number>;
  totalEnrolledActive: number;
} {
  const activeStudentIds = new Set<string>();
  for (const s of students) {
    if (s.status === "active") activeStudentIds.add(s.id);
  }

  const seenStudent = new Set<string>();
  const countByClass = new Map<string, number>();
  let totalEnrolledActive = 0;

  for (const e of enrollments) {
    if (e.enrollment_status && e.enrollment_status !== "active") continue;
    if (!activeStudentIds.has(e.student_id)) continue;
    if (seenStudent.has(e.student_id)) continue;
    seenStudent.add(e.student_id);
    countByClass.set(e.class_id, (countByClass.get(e.class_id) ?? 0) + 1);
    totalEnrolledActive += 1;
  }

  return { activeStudentIds, countByClass, totalEnrolledActive };
}

export interface ReconcileDueRow {
  student_id: string;
  base_amount: number;
  concession_amount: number;
  net_amount: number | null;
  paid_amount: number;
  status: string;
}

export interface ReconcileFamilyRow {
  id: string;
  old_fees_arrears: number | null;
  old_arrears_paid: number | null;
  concession_amount: number | null;
}

export interface PendingFeeScopeBreakdown {
  /** Fees Header scope: unpaid + partial student dues for current session (all student statuses, pre-family-waiver, excl. old arrears) */
  sessionDuesGrossPending: number;
  /** Old arrears pending across all families */
  oldArrearsPending: number;
  /** Dashboard scope: oldArrearsPending + sessionDuesGrossPending */
  dashboardTotalGrossPending: number;
  /** Active-student subset of session dues (gross, pre-family-waiver) */
  activeStudentSessionDuesPending: number;
  /** Family-level concession totals applied in Family Ledger */
  familyConcessionsTotal: number;
  /** Dues belonging to non-active (TC/discontinued) or unlinked students */
  inactiveOrUnlinkedDuesPending: number;
  /** Family Ledger scope: active families net of family concessions & optional auto-waivers */
  familyLedgerNetPending: number;
}

/**
 * Computes and reconciles all three ERP pending-fee scopes from the same raw inputs
 * so differences between Dashboard, Fees Header, and Family Ledger are strictly accounted for.
 */
export function computePendingFeeScopes(params: {
  students: readonly ReconcileStudentRow[];
  families: readonly ReconcileFamilyRow[];
  dues: readonly ReconcileDueRow[];
  autoWaiverByFamily?: Map<string, number>;
}): PendingFeeScopeBreakdown {
  const { students, families, dues, autoWaiverByFamily } = params;

  const activeStudentIds = new Set<string>();
  const studentFamilyMap = new Map<string, string>();
  for (const s of students) {
    if (s.status === "active") activeStudentIds.add(s.id);
    if (s.family_id) studentFamilyMap.set(s.id, s.family_id);
  }

  let sessionDuesGrossPending = 0;
  let activeStudentSessionDuesPending = 0;
  let inactiveOrUnlinkedDuesPending = 0;

  const activeFamilyCurrentDues = new Map<string, number>();
  const activeFamilyCurrentPaid = new Map<string, number>();

  for (const d of dues) {
    if (d.status === "waived") continue;
    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency2(Number(d.base_amount) - Number(d.concession_amount));
    const paid = Number(d.paid_amount) || 0;
    const bal = Math.max(0, roundCurrency2(net - paid));

    if (d.status === "unpaid" || d.status === "partial") {
      sessionDuesGrossPending = roundCurrency2(sessionDuesGrossPending + bal);
      const famId = studentFamilyMap.get(d.student_id);
      if (activeStudentIds.has(d.student_id) && famId) {
        activeStudentSessionDuesPending = roundCurrency2(
          activeStudentSessionDuesPending + bal
        );
      } else {
        inactiveOrUnlinkedDuesPending = roundCurrency2(
          inactiveOrUnlinkedDuesPending + bal
        );
      }
    }

    const famId = studentFamilyMap.get(d.student_id);
    if (activeStudentIds.has(d.student_id) && famId) {
      activeFamilyCurrentDues.set(
        famId,
        roundCurrency2((activeFamilyCurrentDues.get(famId) ?? 0) + net)
      );
      activeFamilyCurrentPaid.set(
        famId,
        roundCurrency2((activeFamilyCurrentPaid.get(famId) ?? 0) + paid)
      );
    }
  }

  let oldArrearsPending = 0;
  let familyConcessionsTotal = 0;
  let familyLedgerNetPending = 0;

  for (const fam of families) {
    const oldArrears = Math.max(0, roundCurrency2(Number(fam.old_fees_arrears) || 0));
    const oldPaid = Math.max(0, roundCurrency2(Number(fam.old_arrears_paid) || 0));
    const famOldPending = Math.max(0, roundCurrency2(oldArrears - oldPaid));
    oldArrearsPending = roundCurrency2(oldArrearsPending + famOldPending);

    const famConc = Math.max(0, roundCurrency2(Number(fam.concession_amount) || 0));
    familyConcessionsTotal = roundCurrency2(familyConcessionsTotal + famConc);

    const autoWaiver = Math.max(
      0,
      roundCurrency2(autoWaiverByFamily?.get(fam.id) ?? 0)
    );
    const curDues = activeFamilyCurrentDues.get(fam.id) ?? 0;
    const curPaid = activeFamilyCurrentPaid.get(fam.id) ?? 0;

    const netPayable = Math.max(
      0,
      roundCurrency2(oldArrears + curDues - famConc - autoWaiver)
    );
    const totalPaid = roundCurrency2(oldPaid + curPaid);
    const pending = Math.max(0, roundCurrency2(netPayable - totalPaid));
    familyLedgerNetPending = roundCurrency2(familyLedgerNetPending + pending);
  }

  return {
    sessionDuesGrossPending,
    oldArrearsPending,
    dashboardTotalGrossPending: roundCurrency2(
      oldArrearsPending + sessionDuesGrossPending
    ),
    activeStudentSessionDuesPending,
    familyConcessionsTotal,
    inactiveOrUnlinkedDuesPending,
    familyLedgerNetPending,
  };
}
