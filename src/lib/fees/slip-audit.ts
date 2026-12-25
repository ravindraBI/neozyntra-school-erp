import {
  normalizePhysicalSlipNo,
  parsePhysicalSlipSequence,
} from "@/lib/fees/family-policy";
import type { CancelledSlipItem, MissingSlipItem } from "@/types/fees";

export interface SlipAuditInputTx {
  receipt_no: string;
  physical_slip_no: string | null;
  payment_date: string;
  status: string;
  cancelled_reason: string | null;
}

export interface SlipAuditResult {
  availablePrefixes: string[];
  selectedPrefix: string;
  rangeStart: number | null;
  rangeEnd: number | null;
  usedCount: number;
  missingSlips: MissingSlipItem[];
  missingTotalCount: number;
  cancelledSlips: CancelledSlipItem[];
  duplicateSlips: { slipNo: string; count: number; receiptNos: string[] }[];
}

/**
 * Extracts numeric parts of all physical_slip_no values (including cancelled ones
 * clearly marked), detects duplicates, and finds every missing/skipped slip number
 * inside either the requested [rangeStart, rangeEnd] or the latest 100 slips.
 */
export function runPhysicalSlipAudit(params: {
  transactions: SlipAuditInputTx[];
  requestedPrefix?: string | null;
  requestedStart?: number | null;
  requestedEnd?: number | null;
}): SlipAuditResult {
  const prefixSet = new Set<string>();
  const validSlipReceipts = new Map<string, string[]>();
  const cancelledSlips: CancelledSlipItem[] = [];

  type ParsedEntry = {
    prefix: string;
    number: number;
    normalized: string;
    padLength: number;
    status: string;
    receipt_no: string;
    payment_date: string;
    cancelled_reason: string | null;
  };
  const parsed: ParsedEntry[] = [];

  for (const tx of params.transactions) {
    const norm = normalizePhysicalSlipNo(tx.physical_slip_no);
    if (!norm) continue;

    if (tx.status === "cancelled") {
      cancelledSlips.push({
        slipNo: norm,
        receiptNo: tx.receipt_no,
        paymentDate: tx.payment_date,
        reason: tx.cancelled_reason,
      });
    } else {
      const list = validSlipReceipts.get(norm) ?? [];
      list.push(tx.receipt_no);
      validSlipReceipts.set(norm, list);
    }

    const seq = parsePhysicalSlipSequence(norm);
    if (!seq) continue;
    prefixSet.add(seq.prefix);
    parsed.push({
      ...seq,
      status: tx.status,
      receipt_no: tx.receipt_no,
      payment_date: tx.payment_date,
      cancelled_reason: tx.cancelled_reason,
    });
  }

  const duplicateSlips = Array.from(validSlipReceipts.entries())
    .filter(([, recs]) => recs.length > 1)
    .map(([slipNo, receiptNos]) => ({
      slipNo,
      count: receiptNos.length,
      receiptNos,
    }));

  const availablePrefixes = Array.from(prefixSet).sort((a, b) =>
    a.localeCompare(b)
  );

  // Pick prefix: requested > most frequently used > ""
  let selectedPrefix = "";
  if (
    params.requestedPrefix !== undefined &&
    params.requestedPrefix !== null &&
    params.requestedPrefix !== "__AUTO__"
  ) {
    selectedPrefix = params.requestedPrefix.trim().toUpperCase();
  } else if (availablePrefixes.length > 0) {
    const counts = new Map<string, number>();
    for (const p of parsed) {
      counts.set(p.prefix, (counts.get(p.prefix) ?? 0) + 1);
    }
    selectedPrefix = availablePrefixes.sort(
      (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0)
    )[0];
    availablePrefixes.sort((a, b) => a.localeCompare(b));
  }

  const scoped = parsed.filter((p) => p.prefix === selectedPrefix);
  const usedNumbers = new Set<number>(scoped.map((p) => p.number));
  const sortedUnique = Array.from(usedNumbers).sort((a, b) => a - b);

  // Detect common zero-padding width (only if leading zeros were actually used)
  const padWidth = scoped.reduce((max, p) => {
    const str = String(p.number);
    return p.padLength > str.length ? Math.max(max, p.padLength) : max;
  }, 0);

  let rangeStart: number | null =
    params.requestedStart !== undefined &&
    params.requestedStart !== null &&
    Number.isFinite(params.requestedStart) &&
    params.requestedStart >= 0
      ? Math.floor(params.requestedStart)
      : null;
  let rangeEnd: number | null =
    params.requestedEnd !== undefined &&
    params.requestedEnd !== null &&
    Number.isFinite(params.requestedEnd) &&
    params.requestedEnd >= 0
      ? Math.floor(params.requestedEnd)
      : null;

  if (rangeStart === null || rangeEnd === null) {
    if (sortedUnique.length > 0) {
      const minUsed = sortedUnique[0];
      const maxUsed = sortedUnique[sortedUnique.length - 1];
      rangeStart =
        rangeStart !== null ? rangeStart : Math.max(minUsed, maxUsed - 99);
      rangeEnd = rangeEnd !== null ? rangeEnd : maxUsed;
    }
  }

  const missingSlips: MissingSlipItem[] = [];
  let missingTotalCount = 0;
  const MAX_RETURNED_CHIPS = 250;
  const MAX_SCAN_SPAN = 5000;

  if (rangeStart !== null && rangeEnd !== null && rangeEnd >= rangeStart) {
    const effectiveEnd = Math.min(rangeEnd, rangeStart + MAX_SCAN_SPAN);
    for (let n = rangeStart; n <= effectiveEnd; n++) {
      if (!usedNumbers.has(n)) {
        missingTotalCount += 1;
        if (missingSlips.length < MAX_RETURNED_CHIPS) {
          const numText =
            padWidth > 0 ? String(n).padStart(padWidth, "0") : String(n);
          missingSlips.push({
            slipNo: `${selectedPrefix}${numText}`,
            prefix: selectedPrefix,
            number: n,
          });
        }
      }
    }
    rangeEnd = effectiveEnd;
  }

  const usedCount =
    rangeStart !== null && rangeEnd !== null
      ? sortedUnique.filter((n) => n >= rangeStart! && n <= rangeEnd!).length
      : sortedUnique.length;

  return {
    availablePrefixes,
    selectedPrefix,
    rangeStart,
    rangeEnd,
    usedCount,
    missingSlips,
    missingTotalCount,
    cancelledSlips: cancelledSlips.slice(0, 100),
    duplicateSlips,
  };
}
