import { formatINR } from "@/lib/fees/calc";
import { formatShortDate } from "@/components/super-admin/helpers";
import type { PaymentMode } from "@/types/fees";

export const PAYMENT_MODE_OPTIONS: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "online", label: "Online" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "card", label: "Card" },
  { value: "split", label: "Split (Cash + Online)" },
];

export function formatPaymentMode(mode: string): string {
  switch (mode) {
    case "cash":
      return "Cash";
    case "upi":
      return "UPI";
    case "bank_transfer":
      return "Bank Transfer";
    case "cheque":
      return "Cheque";
    case "card":
      return "Card";
    case "online":
      return "Online";
    case "split":
      return "Split (Cash + Online)";
    default:
      return mode;
  }
}

export function buildReceiptWhatsAppUrl(params: {
  phone: string;
  schoolName: string;
  studentName: string;
  admissionNo?: string;
  receiptNo: string;
  physicalSlipNo?: string | null;
  amount: number;
  cashAmount?: number;
  onlineAmount?: number;
  oldArrearsPaid?: number;
  currentFeePaid?: number;
  lateFee?: number;
  gstAmount?: number;
  paymentDate: string;
  paymentMode: string;
  remainingBalance?: number;
  receiptUrl?: string;
}): string {
  const digits = params.phone.replace(/[^\d]/g, "");
  const tenDigit = digits.length >= 10 ? digits.slice(-10) : digits;
  const lines = [
    `*${params.schoolName}*`,
    `Fee Payment Receipt`,
    ``,
    `Receipt No: *${params.receiptNo}*`,
  ];
  if (params.physicalSlipNo) {
    lines.push(`Physical Slip: *${params.physicalSlipNo}*`);
  }
  lines.push(
    `Date: ${formatShortDate(params.paymentDate)}`,
    `Student / Family: *${params.studentName}*${
      params.admissionNo ? ` (${params.admissionNo})` : ""
    }`,
    `Amount Paid: *${formatINR(params.amount)}*`
  );
  if (params.paymentMode === "split") {
    lines.push(
      `Split: Cash ${formatINR(params.cashAmount ?? 0)} + Online ${formatINR(
        params.onlineAmount ?? 0
      )}`
    );
  } else {
    lines.push(`Payment Mode: ${formatPaymentMode(params.paymentMode)}`);
  }
  if ((params.oldArrearsPaid ?? 0) > 0 || (params.currentFeePaid ?? 0) > 0) {
    const parts: string[] = [];
    if ((params.oldArrearsPaid ?? 0) > 0) {
      parts.push(`Old Arrears: ${formatINR(params.oldArrearsPaid ?? 0)}`);
    }
    if ((params.currentFeePaid ?? 0) > 0) {
      parts.push(`Current Fee: ${formatINR(params.currentFeePaid ?? 0)}`);
    }
    if ((params.lateFee ?? 0) > 0) {
      parts.push(`Late Fee: ${formatINR(params.lateFee ?? 0)}`);
    }
    if ((params.gstAmount ?? 0) > 0) {
      parts.push(`GST: ${formatINR(params.gstAmount ?? 0)}`);
    }
    lines.push(`Breakdown: ${parts.join(" | ")}`);
  }
  if (params.remainingBalance !== undefined) {
    lines.push(`Balance Remaining: *${formatINR(params.remainingBalance)}*`);
  }
  if (params.receiptUrl) {
    lines.push(``, `View/Print QR Receipt: ${params.receiptUrl}`);
  }
  lines.push(``, `Thank you for your payment!`);
  return `https://wa.me/91${tenDigit}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function buildFamilyReminderWhatsAppUrl(params: {
  phone: string;
  schoolName: string;
  fatherName: string;
  siblingsSummary: string;
  oldArrearsPending: number;
  currentPending: number;
  totalPending: number;
}): string {
  const digits = params.phone.replace(/[^\d]/g, "");
  const tenDigit = digits.length >= 10 ? digits.slice(-10) : digits;
  const lines = [
    `Namaste ${params.fatherName} ji,`,
    ``,
    `This is a polite fee reminder from *${params.schoolName}*.`,
    ``,
    `Student(s): ${params.siblingsSummary}`,
  ];
  if (params.oldArrearsPending > 0) {
    lines.push(`Old Arrears Pending: ${formatINR(params.oldArrearsPending)}`);
  }
  if (params.currentPending > 0) {
    lines.push(`Current Session Due: ${formatINR(params.currentPending)}`);
  }
  lines.push(
    `*Total Pending Balance: ${formatINR(params.totalPending)}*`,
    ``,
    `Kindly arrange to deposit the pending fee at the school office. Please ignore if already paid.`,
    `Thank you!`
  );
  return `https://wa.me/91${tenDigit}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function buildDefaulterWhatsAppUrl(params: {
  phone: string;
  schoolName: string;
  studentName: string;
  classLabel: string;
  pendingPeriods: string[];
  pendingAmount: number;
}): string {
  const digits = params.phone.replace(/[^\d]/g, "");
  const tenDigit = digits.length >= 10 ? digits.slice(-10) : digits;
  const periodsText =
    params.pendingPeriods.length > 0
      ? params.pendingPeriods.join(", ")
      : "Pending Dues";

  const message = [
    `Dear Parent,`,
    ``,
    `This is a gentle fee reminder from *${params.schoolName}*.`,
    ``,
    `Student: *${params.studentName}*`,
    `Class: ${params.classLabel}`,
    `Pending Period(s): ${periodsText}`,
    `Total Due: *${formatINR(params.pendingAmount)}*`,
    ``,
    `Kindly arrange to pay the pending fee at your earliest convenience. If already paid, please ignore this message.`,
  ].join("\n");

  return `https://wa.me/91${tenDigit}?text=${encodeURIComponent(message)}`;
}
