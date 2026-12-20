import { formatINR } from "@/lib/fees/calc";
import { formatShortDate } from "@/components/super-admin/helpers";
import type { PaymentMode } from "@/types/fees";

export const PAYMENT_MODE_OPTIONS: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "card", label: "Card" },
  { value: "online", label: "Online" },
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
    default:
      return mode;
  }
}

export function buildReceiptWhatsAppUrl(params: {
  phone: string;
  schoolName: string;
  studentName: string;
  admissionNo: string;
  receiptNo: string;
  amount: number;
  paymentDate: string;
  paymentMode: string;
  receiptUrl?: string;
}): string {
  const digits = params.phone.replace(/[^\d]/g, "");
  const tenDigit = digits.length >= 10 ? digits.slice(-10) : digits;
  const lines = [
    `*${params.schoolName}*`,
    `Fee Payment Receipt`,
    ``,
    `Receipt No: *${params.receiptNo}*`,
    `Date: ${formatShortDate(params.paymentDate)}`,
    `Student: *${params.studentName}* (${params.admissionNo})`,
    `Amount Paid: *${formatINR(params.amount)}*`,
    `Payment Mode: ${formatPaymentMode(params.paymentMode)}`,
  ];
  if (params.receiptUrl) {
    lines.push(``, `View/Print Receipt: ${params.receiptUrl}`);
  }
  lines.push(``, `Thank you for your payment!`);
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
