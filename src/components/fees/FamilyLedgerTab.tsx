"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  FileText,
  IndianRupee,
  Loader2,
  Printer,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { SkeletonBar, TableSkeletonRows } from "@/components/ui/AsyncStates";
import { ModalPortal } from "@/components/ui/ModalPortal";
import { formatINR, roundCurrency } from "@/lib/fees/calc";
import { fetchFamilyLedgerWithOfflineFallback } from "@/lib/offline/fetchers";
import { submitWithOfflineQueue } from "@/lib/syncEngine";
import { computeFifoAllocation } from "@/lib/fees/family-policy";
import {
  buildFamilyReminderWhatsAppUrl,
  buildReceiptWhatsAppUrl,
  PAYMENT_MODE_OPTIONS,
} from "@/lib/fees/format";
import {
  normalizeFeePolicyConfig,
  type FamilyLedgerItem,
  type FamilyLedgerResponse,
  type PaymentMode,
} from "@/types/fees";

interface FamilyLedgerTabProps {
  onDataChanged: () => void;
  onSwitchToSingleStudent: () => void;
}

interface FamilyCollectSuccess {
  transaction_id: string;
  receipt_no: string;
  physical_slip_no: string | null;
  payment_date: string;
  payment_mode: string;
  total_amount: number;
  cash_amount: number;
  online_amount: number;
  late_fee: number;
  gst_amount: number;
  old_arrears_paid: number;
  current_fee_paid: number;
  father_name: string;
  family_code: string;
  phone: string;
  remainingBalance: number;
}

function getTodayIstString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function FamilyLedgerTab({
  onDataChanged,
  onSwitchToSingleStudent,
}: FamilyLedgerTabProps) {
  const { school, settings, activeSessionId, profile } = useSchoolContext();
  const isSchoolAdmin = profile.role === "school_admin";
  const schoolFeeConfig = normalizeFeePolicyConfig(settings?.fee_config);

  // Filters
  const [search, setSearch] = useState("");
  const [classId, setClassId] = useState("all");
  const [village, setVillage] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [siblingsOnly, setSiblingsOnly] = useState(false);

  const ledgerUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (activeSessionId) params.set("sessionId", activeSessionId);
    if (search.trim()) params.set("search", search.trim());
    if (classId !== "all") params.set("classId", classId);
    if (village !== "all") params.set("village", village);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (siblingsOnly) params.set("siblingsOnly", "true");
    return `/api/school/fees/family-ledger?${params.toString()}`;
  }, [activeSessionId, search, classId, village, statusFilter, siblingsOnly]);

  const isUnfilteredLedger =
    !search.trim() &&
    classId === "all" &&
    village === "all" &&
    statusFilter === "all" &&
    !siblingsOnly;

  const {
    data,
    error: swrError,
    isLoading,
    isValidating,
    mutate,
  } = useSWR<FamilyLedgerResponse>(
    ledgerUrl,
    (url: string) =>
      fetchFamilyLedgerWithOfflineFallback({
        url,
        schoolId: school.id,
        role: profile.role,
        sessionId: activeSessionId,
        sessionName: null,
        search: search.trim(),
        classId,
        village,
        siblingsOnly,
        status: statusFilter,
        feeConfig: schoolFeeConfig,
        isUnfiltered: isUnfilteredLedger,
      }),
    { keepPreviousData: true }
  );

  const families = data?.families ?? [];
  const kpis = data?.kpis;
  const classes = data?.classes ?? [];
  const villages = data?.villages ?? [];
  const feeConfig = data?.feeConfig ?? schoolFeeConfig;

  const [notice, setNotice] = useState<string | null>(null);

  // Collect Combined Fee modal state
  const [collectTarget, setCollectTarget] = useState<FamilyLedgerItem | null>(
    null
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [feeAmountInput, setFeeAmountInput] = useState("");
  const [cashAmountInput, setCashAmountInput] = useState("");
  const [onlineAmountInput, setOnlineAmountInput] = useState("");
  const [lateFeeInput, setLateFeeInput] = useState("0");
  const [gstInput, setGstInput] = useState("0");
  const [physicalSlipNo, setPhysicalSlipNo] = useState("");
  const [installmentLabel, setInstallmentLabel] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => getTodayIstString());
  const [referenceNo, setReferenceNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [priorityStudentId, setPriorityStudentId] = useState("");
  const [isCollecting, setIsCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collectSuccess, setCollectSuccess] =
    useState<FamilyCollectSuccess | null>(null);

  // Edit Family Account modal state
  const [editTarget, setEditTarget] = useState<FamilyLedgerItem | null>(null);
  const [editOldArrears, setEditOldArrears] = useState("0");
  const [editVillage, setEditVillage] = useState("");
  const [editWhatsApp, setEditWhatsApp] = useState("");
  const [editConcessionAmt, setEditConcessionAmt] = useState("0");
  const [editConcessionReason, setEditConcessionReason] = useState("");
  const [editAnnualIncome, setEditAnnualIncome] = useState("");
  const [editPortalEnabled, setEditPortalEnabled] = useState(true);
  const [isResettingPin, setIsResettingPin] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function openCollectModal(fam: FamilyLedgerItem) {
    const defaultLate = feeConfig.defaultLateFee || 0;
    const defaultCore = fam.total_pending > 0 ? fam.total_pending : 0;
    const defaultTotal = roundCurrency(defaultCore + defaultLate);

    setCollectTarget(fam);
    setCollectError(null);
    setCollectSuccess(null);
    setPaymentMode("cash");
    setFeeAmountInput(defaultCore > 0 ? String(defaultCore) : "");
    setCashAmountInput(defaultTotal > 0 ? String(defaultTotal) : "");
    setOnlineAmountInput("");
    setLateFeeInput(String(defaultLate));
    setGstInput("0");
    setPhysicalSlipNo("");
    setInstallmentLabel("");
    setPaymentDate(getTodayIstString());
    setReferenceNo("");
    setRemarks("");
    setPriorityStudentId("");
  }

  function openEditModal(fam: FamilyLedgerItem) {
    setEditTarget(fam);
    setEditError(null);
    setEditOldArrears(String(fam.old_fees_arrears));
    setEditVillage(fam.village ?? "");
    setEditWhatsApp(fam.whatsapp_number ?? fam.primary_phone);
    setEditConcessionAmt(String(fam.concession_amount));
    setEditConcessionReason(fam.concession_reason ?? "");
    setEditAnnualIncome(
      fam.annual_income !== null ? String(fam.annual_income) : ""
    );
    setEditPortalEnabled(fam.portal_enabled !== false);
  }

  const lateFeeNum = Math.max(0, roundCurrency(Number(lateFeeInput) || 0));
  const gstNum = Math.max(0, roundCurrency(Number(gstInput) || 0));
  const cashNum = Math.max(0, roundCurrency(Number(cashAmountInput) || 0));
  const onlineNum = Math.max(0, roundCurrency(Number(onlineAmountInput) || 0));

  const effectiveTotalPaying = useMemo(() => {
    if (paymentMode === "split") {
      return roundCurrency(cashNum + onlineNum);
    }
    const core = Math.max(0, roundCurrency(Number(feeAmountInput) || 0));
    return roundCurrency(core + lateFeeNum + gstNum);
  }, [paymentMode, cashNum, onlineNum, feeAmountInput, lateFeeNum, gstNum]);

  const effectiveAmountForFifo = useMemo(
    () => Math.max(0, roundCurrency(effectiveTotalPaying - lateFeeNum - gstNum)),
    [effectiveTotalPaying, lateFeeNum, gstNum]
  );

  // Live FIFO preview using the exact same shared pure allocator as the server
  const fifoPreview = useMemo(() => {
    if (!collectTarget) return null;
    const pendingDues = collectTarget.siblings.flatMap((sib) =>
      sib.pending_items.map((d) => ({
        due_id: d.due_id,
        student_id: sib.student_id,
        student_name: sib.full_name,
        admission_no: sib.admission_no,
        scholar_no: sib.scholar_no,
        class_name: sib.class_name,
        class_label: sib.class_label,
        display_order: sib.display_order,
        fee_head_name: d.fee_head_name,
        billing_period: d.billing_period,
        due_date: d.due_date,
        balance_amount: d.balance_amount,
        is_waived_by_policy: d.is_waived_by_policy,
      }))
    );
    return computeFifoAllocation({
      amountForFees: effectiveAmountForFifo,
      oldArrearsPending: collectTarget.old_arrears_pending,
      pendingDues,
      priorityStudentId: priorityStudentId || null,
    });
  }, [collectTarget, effectiveAmountForFifo, priorityStudentId]);

  async function handleCollectSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!collectTarget) return;
    setCollectError(null);

    if (feeConfig.requirePhysicalSlipNo && !physicalSlipNo.trim()) {
      setCollectError("Physical Slip No. is required by your school's Fee Policy.");
      return;
    }
    if (effectiveTotalPaying <= 0) {
      setCollectError("Enter a payment amount greater than ₹0.");
      return;
    }
    if (paymentMode === "split" && (cashNum <= 0 || onlineNum <= 0)) {
      setCollectError(
        "Split mode requires both Cash and Online amounts to be greater than ₹0."
      );
      return;
    }
    if (effectiveTotalPaying < roundCurrency(lateFeeNum + gstNum)) {
      setCollectError("Total payment must cover Late Fee + GST.");
      return;
    }

    setIsCollecting(true);
    try {
      const payload = {
        academic_session_id: activeSessionId,
        family_id: collectTarget.family_id,
        payment_date: paymentDate,
        payment_mode: paymentMode,
        total_amount: effectiveTotalPaying,
        cash_amount:
          paymentMode === "split"
            ? cashNum
            : paymentMode === "cash"
              ? effectiveTotalPaying
              : 0,
        online_amount:
          paymentMode === "split"
            ? onlineNum
            : paymentMode !== "cash"
              ? effectiveTotalPaying
              : 0,
        late_fee: lateFeeNum,
        gst_amount: gstNum,
        physical_slip_no: physicalSlipNo.trim() || null,
        installment_label: installmentLabel.trim() || null,
        reference_no: referenceNo.trim() || null,
        remarks: remarks.trim() || null,
        priority_student_id: priorityStudentId || null,
      };

      const outcome = await submitWithOfflineQueue<Partial<FamilyCollectSuccess>>({
        schoolId: school.id,
        role: profile.role,
        module: "fees",
        tableName: "fee_transactions",
        action: "create",
        endpoint: "/api/school/fees/collect-family",
        method: "POST",
        body: payload,
      });

      if (outcome.mode === "error") {
        setCollectError(outcome.error);
        return;
      }

      if (outcome.mode === "queued") {
        setCollectTarget(null);
        setNotice(
          `Saved offline - will sync automatically (Ref: ${outcome.clientUuid.slice(0, 8)}). Receipt number will be issued after sync.`
        );
        return;
      }

      const json = outcome.data;
      if (!json.transaction_id || !json.receipt_no) {
        setCollectError("Failed to collect family fee: missing receipt reference.");
        return;
      }

      const paidCore = roundCurrency(
        Number(json.old_arrears_paid ?? 0) + Number(json.current_fee_paid ?? 0)
      );
      const remainingBalance = Math.max(
        0,
        roundCurrency(collectTarget.total_pending - paidCore)
      );

      setCollectSuccess({
        transaction_id: json.transaction_id,
        receipt_no: json.receipt_no,
        physical_slip_no: json.physical_slip_no ?? null,
        payment_date: json.payment_date ?? paymentDate,
        payment_mode: json.payment_mode ?? paymentMode,
        total_amount: Number(json.total_amount ?? effectiveTotalPaying),
        cash_amount: Number(json.cash_amount ?? 0),
        online_amount: Number(json.online_amount ?? 0),
        late_fee: Number(json.late_fee ?? lateFeeNum),
        gst_amount: Number(json.gst_amount ?? gstNum),
        old_arrears_paid: Number(json.old_arrears_paid ?? 0),
        current_fee_paid: Number(json.current_fee_paid ?? 0),
        father_name: json.father_name ?? collectTarget.father_name,
        family_code: json.family_code ?? collectTarget.family_code,
        phone:
          json.phone ??
          collectTarget.whatsapp_number ??
          collectTarget.primary_phone,
        remainingBalance,
      });

      void mutate();
      onDataChanged();
    } catch (err) {
      setCollectError(
        err instanceof Error ? err.message : "Network error collecting fee."
      );
    } finally {
      setIsCollecting(false);
    }
  }

  async function handleSaveEditFamily(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editTarget) return;
    setEditError(null);
    setIsSavingEdit(true);
    try {
      const res = await fetch(
        `/api/school/fees/family/${editTarget.family_id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            old_fees_arrears: Number(editOldArrears) || 0,
            village: editVillage.trim() || null,
            whatsapp_number: editWhatsApp.trim() || null,
            concession_amount: Number(editConcessionAmt) || 0,
            concession_reason: editConcessionReason.trim() || null,
            annual_income: editAnnualIncome.trim()
              ? Number(editAnnualIncome)
              : null,
            portal_enabled: editPortalEnabled,
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(json.error || "Failed to update family account.");
        return;
      }
      setEditTarget(null);
      setNotice(`Updated fee account for ${editTarget.father_name}.`);
      await mutate();
      onDataChanged();
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleResetPortalPin() {
    if (!editTarget) return;
    if (
      !window.confirm(
        `Reset Parent Portal PIN for ${editTarget.father_name}? They will be able to sign in using any active child's Date of Birth again.`
      )
    ) {
      return;
    }
    setEditError(null);
    setIsResettingPin(true);
    try {
      const res = await fetch(
        `/api/school/fees/family/${editTarget.family_id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reset_portal_pin: true }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(json.error || "Failed to reset portal PIN.");
        return;
      }
      setEditTarget((prev) =>
        prev ? { ...prev, portal_has_pin: false } : prev
      );
      setNotice(
        `Portal PIN reset for ${editTarget.father_name}. Parents can now log in with child DOB.`
      );
      await mutate();
    } finally {
      setIsResettingPin(false);
    }
  }

  const callSheetHref = useMemo(() => {
    const p = new URLSearchParams();
    if (classId !== "all") p.set("classId", classId);
    if (village !== "all") p.set("village", village);
    if (activeSessionId) p.set("sessionId", activeSessionId);
    const qs = p.toString();
    return `/dashboard/fees/defaulters-print${qs ? `?${qs}` : ""}`;
  }, [classId, village, activeSessionId]);

  return (
    <div className="space-y-5">
      {/* Live KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="erp-card rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Total Expected
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {isLoading && !data ? (
              <SkeletonBar className="h-7 w-24" />
            ) : swrError && !data ? (
              "—"
            ) : (
              formatINR(kpis?.totalExpected ?? 0)
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {isLoading && !data ? (
              <SkeletonBar className="h-3 w-28" />
            ) : swrError && !data ? (
              "Active families"
            ) : (
              <>
                {kpis?.totalFamilies ?? 0} families
                {(kpis?.totalConcessions ?? 0) > 0
                  ? ` · ${formatINR(kpis?.totalConcessions ?? 0)} conc.`
                  : ""}
              </>
            )}
          </p>
        </div>

        <div className="erp-card rounded-2xl border-amber-200/70 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
            Old Arrears Pending
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-900 sm:text-2xl">
            {isLoading && !data ? (
              <SkeletonBar className="h-7 w-24" />
            ) : swrError && !data ? (
              "—"
            ) : (
              formatINR(kpis?.oldArrearsPending ?? 0)
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {isLoading && !data ? (
              <SkeletonBar className="h-3 w-28" />
            ) : swrError && !data ? (
              "Prior-session carry-forward"
            ) : (
              <>
                Cleared: {formatINR(kpis?.oldArrearsPaidTotal ?? 0)} /{" "}
                {formatINR(kpis?.oldArrearsTotal ?? 0)}
              </>
            )}
          </p>
        </div>

        <div className="erp-card rounded-2xl border-emerald-200/70 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
            Current Collected
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-800 sm:text-2xl">
            {isLoading && !data ? (
              <SkeletonBar className="h-7 w-24" />
            ) : swrError && !data ? (
              "—"
            ) : (
              formatINR(kpis?.currentCollected ?? 0)
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {isLoading && !data ? (
              <SkeletonBar className="h-3 w-28" />
            ) : swrError && !data ? (
              "Active-student session payments"
            ) : (
              <>Total incl. arrears: {formatINR(kpis?.totalCollected ?? 0)}</>
            )}
          </p>
        </div>

        <div
          className="erp-card rounded-2xl border-rose-200/70 p-4"
          title="Active families only: Old Arrears + Current Session Dues − Family Concessions − 3rd-Child Auto-Waivers − Payments"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
            Net Pending (Families)
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-800 sm:text-2xl">
            {isLoading && !data ? (
              <SkeletonBar className="h-7 w-24" />
            ) : swrError && !data ? (
              "—"
            ) : (
              formatINR(kpis?.netPending ?? 0)
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {isLoading && !data ? (
              <SkeletonBar className="h-3 w-32" />
            ) : swrError && !data ? (
              "After concessions & waivers"
            ) : (
              <>
                <span className="font-semibold text-emerald-700">
                  {kpis?.clearedCount ?? 0} cleared
                </span>{" "}
                · {kpis?.partialCount ?? 0} partial ·{" "}
                <span className="font-semibold text-rose-700">
                  {kpis?.pendingCount ?? 0} pending
                </span>
              </>
            )}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Active families · net of waivers &amp; arrears
          </p>
        </div>
      </div>

      {/* Policy active banners */}
      {feeConfig.autoWaiveThirdChild && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2 text-xs text-indigo-800">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
          <span>
            <strong>3rd-Child Auto-Waiver Active:</strong> Lowest-grade child&apos;s
            tuition is automatically waived in families with 3+ active kids
            {(kpis?.totalAutoWaivers ?? 0) > 0
              ? ` (Total waived: ${formatINR(kpis?.totalAutoWaivers ?? 0)}).`
              : "."}
          </span>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {swrError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{swrError.message || "Failed to load family fee ledger."}</span>
        </div>
      )}

      {/* High-Speed Slicers Toolbar */}
      <section className="erp-card overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search father, child, phone, village, family code..."
                className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSwitchToSingleStudent}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
                Single-Student Counter
              </button>
              <Link
                href={callSheetHref}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <FileText className="h-3.5 w-3.5" />
                Defaulter Call Sheet PDF
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>

            <select
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Villages / Areas</option>
              {villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "pending", label: "Pending" },
                  { id: "partial", label: "Partial" },
                  { id: "cleared", label: "Cleared" },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatusFilter(s.id)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    statusFilter === s.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={siblingsOnly}
                onChange={(e) => setSiblingsOnly(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
              />
              <Users className="h-3.5 w-3.5 text-indigo-600" />
              <span>Siblings Only (2+ kids)</span>
            </label>
          </div>
        </div>

        {/* Ledger Table */}
        {Boolean(data) && isValidating && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 border-b border-indigo-200/70 bg-indigo-50/80 px-4 py-1.5 text-[11px] font-semibold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-300"
          >
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Updating family ledger...</span>
          </div>
        )}
        <div
          className="sidebar-scroll max-h-[65vh] overflow-auto"
          aria-busy={isValidating}
        >
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="px-4 py-3">Family &amp; Contact</th>
                <th className="px-3 py-3">Village</th>
                <th className="px-3 py-3">Linked Siblings</th>
                <th className="px-3 py-3 text-right">Old Arrears</th>
                <th className="px-3 py-3 text-right">Current Dues</th>
                <th className="px-3 py-3 text-right">Net Payable</th>
                <th className="px-3 py-3 text-right">Pending</th>
                <th className="px-3 py-3">Status</th>
                <th className="sticky right-0 z-20 whitespace-nowrap border-l border-[var(--border)] bg-[#FAFAFA] px-4 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] dark:bg-[#171717]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-[var(--border)] bg-[var(--surface)] transition-opacity duration-150 ${
                Boolean(data) && isValidating ? "opacity-70" : "opacity-100"
              }`}
            >
              {isLoading && !data ? (
                <TableSkeletonRows rows={8} cols={9} />
              ) : families.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500">
                    No families matched your filters.
                  </td>
                </tr>
              ) : (
                families.map((fam) => {
                  const waPhone = fam.whatsapp_number || fam.primary_phone;
                  const siblingsSummary = fam.siblings
                    .map((s) => `${s.full_name} (${s.class_label})`)
                    .join(", ");

                  return (
                    <tr
                      key={fam.family_id}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {fam.father_name}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                            {fam.family_code}
                          </span>
                        </div>
                        {fam.mother_name && (
                          <p className="text-[11px] text-slate-500">
                            Mother: {fam.mother_name}
                          </p>
                        )}
                        <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                          {fam.primary_phone}
                          {fam.whatsapp_number &&
                          fam.whatsapp_number !== fam.primary_phone
                            ? ` · WA: ${fam.whatsapp_number}`
                            : ""}
                        </p>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                        {fam.village || <span className="text-slate-400">—</span>}
                      </td>

                      <td className="max-w-xs px-3 py-3">
                        {fam.siblings.length === 0 ? (
                          <span className="text-slate-400">No active students</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {fam.siblings.map((s) => (
                              <span
                                key={s.student_id}
                                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] ${
                                  s.is_third_child_waived
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-slate-200 bg-slate-50 text-slate-700"
                                }`}
                              >
                                <span className="font-semibold">{s.full_name}</span>
                                <span className="text-slate-500">
                                  ({s.class_label})
                                </span>
                                {s.is_third_child_waived ? (
                                  <span className="rounded bg-emerald-600 px-1 text-[9px] font-bold text-white">
                                    FREE
                                  </span>
                                ) : s.pending_due > 0 ? (
                                  <span className="font-mono font-semibold text-rose-700">
                                    {formatINR(s.pending_due)}
                                  </span>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums">
                        <p className="font-semibold text-amber-800">
                          {formatINR(fam.old_arrears_pending)}
                        </p>
                        {fam.old_fees_arrears > 0 && (
                          <p className="text-[10px] text-slate-400">
                            of {formatINR(fam.old_fees_arrears)}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums">
                        <p className="text-slate-800">
                          {formatINR(fam.current_dues_total)}
                        </p>
                        <p className="text-[10px] text-emerald-700">
                          Paid: {formatINR(fam.current_paid_total)}
                        </p>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums">
                        <p className="font-semibold text-slate-900">
                          {formatINR(fam.net_payable)}
                        </p>
                        {(fam.concession_amount > 0 ||
                          fam.auto_waiver_amount > 0) && (
                          <p className="text-[10px] text-indigo-700">
                            -{formatINR(fam.concession_amount + fam.auto_waiver_amount)}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-sm font-bold tabular-nums">
                        <span
                          className={
                            fam.status === "Cleared"
                              ? "text-emerald-700"
                              : fam.status === "Partial"
                                ? "text-amber-700"
                                : "text-rose-700"
                          }
                        >
                          {formatINR(fam.total_pending)}
                        </span>
                        {fam.last_payment_date && (
                          <p className="text-[10px] font-normal text-slate-400">
                            Last: {formatShortDate(fam.last_payment_date)}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                            fam.status === "Cleared"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : fam.status === "Partial"
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-rose-200 bg-rose-50 text-rose-700"
                          }`}
                        >
                          {fam.status}
                        </span>
                      </td>

                      <td className="sticky right-0 z-10 whitespace-nowrap border-l border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCollectModal(fam)}
                            disabled={fam.siblings.length === 0}
                            className="nz-accent-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold shadow-xs disabled:opacity-40"
                          >
                            <IndianRupee className="h-3 w-3" />
                            <span>Collect</span>
                          </button>

                          {isSchoolAdmin && (
                            <button
                              type="button"
                              onClick={() => openEditModal(fam)}
                              title="Edit Family Account"
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {fam.total_pending > feeConfig.roundingTolerance && (
                            <a
                              href={buildFamilyReminderWhatsAppUrl({
                                phone: waPhone,
                                schoolName: school.name,
                                fatherName: fam.father_name,
                                siblingsSummary:
                                  siblingsSummary || fam.family_code,
                                oldArrearsPending: fam.old_arrears_pending,
                                currentPending: fam.current_pending_total,
                                totalPending: fam.total_pending,
                              })}
                              target="_blank"
                              rel="noreferrer"
                              title="Send WhatsApp Fee Reminder"
                              className="inline-flex items-center justify-center rounded-lg bg-[#16A34A] p-1.5 text-white transition hover:bg-[#15803D]"
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Collect Combined Fee Modal (Split + FIFO + Physical Slip Guard) */}
      <ModalPortal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        ariaLabel="Collect Combined Family Fee"
        maxWidthClass="max-w-2xl"
      >
        {collectTarget && (
          <div className="sidebar-scroll flex-1 overflow-y-auto">
            {collectSuccess ? (
              <div>
                <div className="bg-emerald-700 px-6 py-5 text-white">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-6 w-6" />
                    <div>
                      <h3 className="text-lg font-bold">
                        Family Fee Receipt Issued!
                      </h3>
                      <p className="text-xs text-emerald-100">
                        FIFO arrears &amp; sibling dues updated cleanly.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="space-y-4 p-6">
                  <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Receipt No</dt>
                      <dd className="mt-0.5 font-mono font-bold text-slate-900">
                        {collectSuccess.receipt_no}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Physical Slip</dt>
                      <dd className="mt-0.5 font-mono font-bold text-slate-900">
                        {collectSuccess.physical_slip_no || "—"}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <dt className="text-emerald-700">Total Paid</dt>
                      <dd className="mt-0.5 font-mono text-base font-bold text-emerald-900">
                        {formatINR(collectSuccess.total_amount)}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <dt className="text-slate-500">Payment Split</dt>
                      <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900">
                        Cash {formatINR(collectSuccess.cash_amount)} · Online{" "}
                        {formatINR(collectSuccess.online_amount)}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <dt className="text-amber-700">Old Arrears Cleared</dt>
                      <dd className="mt-0.5 font-mono font-bold text-amber-900">
                        {formatINR(collectSuccess.old_arrears_paid)}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                      <dt className="text-indigo-700">Current Fee Cleared</dt>
                      <dd className="mt-0.5 font-mono font-bold text-indigo-900">
                        {formatINR(collectSuccess.current_fee_paid)}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Link
                      href={`/dashboard/fees/receipt/${collectSuccess.transaction_id}`}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Printer className="h-4 w-4" />
                      Print QR Fee Slip
                    </Link>
                    <a
                      href={buildReceiptWhatsAppUrl({
                        phone: collectSuccess.phone,
                        schoolName: school.name,
                        studentName: `${collectSuccess.father_name} (${collectSuccess.family_code})`,
                        receiptNo: collectSuccess.receipt_no,
                        physicalSlipNo: collectSuccess.physical_slip_no,
                        amount: collectSuccess.total_amount,
                        cashAmount: collectSuccess.cash_amount,
                        onlineAmount: collectSuccess.online_amount,
                        oldArrearsPaid: collectSuccess.old_arrears_paid,
                        currentFeePaid: collectSuccess.current_fee_paid,
                        lateFee: collectSuccess.late_fee,
                        gstAmount: collectSuccess.gst_amount,
                        paymentDate: collectSuccess.payment_date,
                        paymentMode: collectSuccess.payment_mode,
                        remainingBalance: collectSuccess.remainingBalance,
                        receiptUrl:
                          typeof window !== "undefined"
                            ? `${window.location.origin}/dashboard/fees/receipt/${collectSuccess.transaction_id}`
                            : undefined,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#15803D]"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      Share on WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setCollectTarget(null);
                        setCollectSuccess(null);
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
                  <div>
                    <h3 className="text-base font-bold">
                      Collect Combined Family Fee
                    </h3>
                    <p className="text-xs text-slate-300">
                      {collectTarget.father_name} ({collectTarget.family_code}) ·{" "}
                      {collectTarget.siblings_count} child(ren) · Pending:{" "}
                      {formatINR(collectTarget.total_pending)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCollectTarget(null)}
                    className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <form onSubmit={handleCollectSubmit} className="space-y-4 p-6">
                  {collectError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{collectError}</span>
                    </div>
                  )}

                  {/* Quick Amount Pills */}
                  {paymentMode !== "split" && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-semibold text-slate-500">Quick fill:</span>
                      <button
                        type="button"
                        onClick={() =>
                          setFeeAmountInput(String(collectTarget.total_pending))
                        }
                        className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Full Balance ({formatINR(collectTarget.total_pending)})
                      </button>
                      {collectTarget.old_arrears_pending > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFeeAmountInput(
                              String(collectTarget.old_arrears_pending)
                            )
                          }
                          className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          Old Arrears ({formatINR(collectTarget.old_arrears_pending)})
                        </button>
                      )}
                      {collectTarget.total_pending > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFeeAmountInput(
                              String(Math.round(collectTarget.total_pending / 2))
                            )
                          }
                          className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          50% ({formatINR(Math.round(collectTarget.total_pending / 2))})
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Payment Mode *
                      <select
                        value={paymentMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as PaymentMode;
                          if (nextMode === "split" && paymentMode !== "split") {
                            const half = Math.floor(effectiveTotalPaying / 2);
                            setCashAmountInput(half > 0 ? String(half) : "");
                            setOnlineAmountInput(
                              effectiveTotalPaying - half > 0
                                ? String(
                                    roundCurrency(effectiveTotalPaying - half)
                                  )
                                : ""
                            );
                          }
                          setPaymentMode(nextMode);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal"
                      >
                        {PAYMENT_MODE_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-semibold text-slate-700">
                      Payment Date *
                      <input
                        type="date"
                        required
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                      />
                    </label>

                    <label className="block text-xs font-semibold text-slate-700">
                      Physical Slip No.{" "}
                      {feeConfig.requirePhysicalSlipNo ? (
                        <span className="text-rose-600">*</span>
                      ) : (
                        <span className="font-normal text-slate-400">(opt)</span>
                      )}
                      <input
                        required={feeConfig.requirePhysicalSlipNo}
                        value={physicalSlipNo}
                        onChange={(e) =>
                          setPhysicalSlipNo(e.target.value.toUpperCase())
                        }
                        placeholder="e.g. E2430"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold uppercase"
                      />
                    </label>
                  </div>

                  {/* Amount Inputs */}
                  {paymentMode === "split" ? (
                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 sm:grid-cols-3">
                      <label className="block text-xs font-semibold text-slate-700">
                        Cash Amount (₹) *
                        <input
                          type="number"
                          min={0.01}
                          step="0.01"
                          required
                          value={cashAmountInput}
                          onChange={(e) => setCashAmountInput(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Online / UPI Amount (₹) *
                        <input
                          type="number"
                          min={0.01}
                          step="0.01"
                          required
                          value={onlineAmountInput}
                          onChange={(e) => setOnlineAmountInput(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold"
                        />
                      </label>
                      <div className="flex flex-col justify-center rounded-lg bg-white px-3 py-2 border border-indigo-200">
                        <span className="text-[10px] font-semibold uppercase text-indigo-600">
                          Split Total
                        </span>
                        <span className="font-mono text-lg font-black text-slate-900">
                          {formatINR(effectiveTotalPaying)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <label className="block text-xs font-semibold text-slate-700">
                        Fee Amount (₹) *
                        <input
                          type="number"
                          min={0.01}
                          step="0.01"
                          required
                          value={feeAmountInput}
                          onChange={(e) => setFeeAmountInput(e.target.value)}
                          placeholder="0.00"
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-bold"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        Late Fee (₹)
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={lateFeeInput}
                          onChange={(e) => setLateFeeInput(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        GST (₹)
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={gstInput}
                          onChange={(e) => setGstInput(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                        />
                      </label>
                    </div>
                  )}

                  {paymentMode === "split" && (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-xs font-semibold text-slate-700">
                        Late Fee (₹)
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={lateFeeInput}
                          onChange={(e) => setLateFeeInput(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-700">
                        GST (₹)
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={gstInput}
                          onChange={(e) => setGstInput(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                        />
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Installment Label
                      <input
                        value={installmentLabel}
                        onChange={(e) => setInstallmentLabel(e.target.value)}
                        placeholder="e.g. 1st Installment"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      UTR / Cheque / Ref No
                      <input
                        value={referenceNo}
                        onChange={(e) => setReferenceNo(e.target.value)}
                        placeholder="Optional"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                      />
                    </label>
                    {collectTarget.siblings.length > 1 && (
                      <label className="block text-xs font-semibold text-slate-700">
                        Sibling Priority (after Arrears)
                        <select
                          value={priorityStudentId}
                          onChange={(e) => setPriorityStudentId(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal"
                        >
                          <option value="">Auto (Oldest Due / Lowest Grade)</option>
                          {collectTarget.siblings.map((s) => (
                            <option key={s.student_id} value={s.student_id}>
                              {s.full_name} ({s.class_label})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  <label className="block text-xs font-semibold text-slate-700">
                    Remarks
                    <input
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Optional note printed on receipt"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                    />
                  </label>

                  {/* Live FIFO Allocation Preview */}
                  {fifoPreview && effectiveTotalPaying > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">
                          Live FIFO Allocation Preview
                        </span>
                        <span className="font-mono font-bold text-indigo-700">
                          Total Receipt: {formatINR(effectiveTotalPaying)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px]">
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5">
                          <span className="block text-amber-700">Old Arrears</span>
                          <strong className="font-mono text-amber-900">
                            {formatINR(fifoPreview.oldArrearsAllocated)}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1.5">
                          <span className="block text-indigo-700">Current Dues</span>
                          <strong className="font-mono text-indigo-900">
                            {formatINR(fifoPreview.currentDuesAllocated)}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                          <span className="block text-slate-500">Late + GST</span>
                          <strong className="font-mono text-slate-900">
                            {formatINR(roundCurrency(lateFeeNum + gstNum))}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                          <span className="block text-slate-500">Unallocated</span>
                          <strong className="font-mono text-slate-900">
                            {formatINR(fifoPreview.unallocatedAmount)}
                          </strong>
                        </div>
                      </div>

                      {fifoPreview.itemAllocations.length > 0 && (
                        <div className="max-h-32 overflow-y-auto divide-y divide-slate-200/70 rounded-lg border border-slate-200 bg-white">
                          {fifoPreview.itemAllocations.map((it) => (
                            <div
                              key={it.due_id}
                              className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]"
                            >
                              <span className="truncate text-slate-700">
                                <strong>{it.student_name}</strong> ({it.class_label}) —{" "}
                                {it.fee_head_name} ({it.billing_period})
                              </span>
                              <span className="shrink-0 font-mono font-bold text-emerald-700">
                                {formatINR(it.allocated_amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setCollectTarget(null)}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isCollecting || effectiveTotalPaying <= 0}
                      className="nz-accent-btn inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-semibold shadow-sm disabled:opacity-50"
                    >
                      {isCollecting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Issuing Receipt...</span>
                        </>
                      ) : (
                        <span>
                          Collect {formatINR(effectiveTotalPaying)} &amp; Print
                        </span>
                      )}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        )}
      </ModalPortal>

      {/* Edit Family Account Modal (school_admin only) */}
      <ModalPortal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        ariaLabel="Edit Family Fee Account"
        maxWidthClass="max-w-lg"
      >
        {editTarget && (
          <>
            <div className="flex shrink-0 items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <div>
                <h3 className="text-base font-bold">Edit Family Fee Account</h3>
                <p className="text-xs text-slate-300">
                  {editTarget.father_name} ({editTarget.family_code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                aria-label="Close edit family fee account dialog"
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditFamily} className="sidebar-scroll flex-1 space-y-4 overflow-y-auto p-6">
              {editError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {editError}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Old Fees Arrears (₹)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editOldArrears}
                    onChange={(e) => setEditOldArrears(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Village / Area
                  <input
                    value={editVillage}
                    onChange={(e) => setEditVillage(e.target.value)}
                    placeholder="e.g. Rampura"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  WhatsApp Number
                  <input
                    value={editWhatsApp}
                    onChange={(e) => setEditWhatsApp(e.target.value)}
                    placeholder="10-digit WhatsApp no."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Annual Income (₹)
                  <input
                    type="number"
                    min={0}
                    value={editAnnualIncome}
                    onChange={(e) => setEditAnnualIncome(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Family Concession (₹)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editConcessionAmt}
                    onChange={(e) => setEditConcessionAmt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Concession Reason
                  <input
                    value={editConcessionReason}
                    onChange={(e) => setEditConcessionReason(e.target.value)}
                    placeholder="Principal waiver / Sibling discount"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal"
                  />
                </label>
              </div>

              {/* Parent Portal Access Controls */}
              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">
                      Parent &amp; Student Portal Access
                    </p>
                    <p className="text-[11px] text-slate-500">
                      PIN Status:{" "}
                      <strong className="text-slate-700">
                        {editTarget.portal_has_pin
                          ? "Custom 4-digit PIN set"
                          : "Using Child DOB"}
                      </strong>
                      {editTarget.portal_last_login
                        ? ` · Last login: ${formatShortDate(
                            editTarget.portal_last_login.slice(0, 10)
                          )}`
                        : " · Never logged in"}
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={editPortalEnabled}
                      onChange={(e) => setEditPortalEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>{editPortalEnabled ? "Enabled" : "Blocked"}</span>
                  </label>
                </div>

                {editTarget.portal_has_pin && (
                  <button
                    type="button"
                    onClick={() => void handleResetPortalPin()}
                    disabled={isResettingPin}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                  >
                    {isResettingPin && (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    )}
                    Reset Portal PIN (revert to Child DOB)
                  </button>
                )}
              </div>

              <p className="text-[11px] text-slate-500">
                Changes are logged to the Audit Log as{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                  FAMILY_FEE_ACCOUNT_UPDATED
                </code>
                .
              </p>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  {isSavingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Family Account
                </button>
              </div>
            </form>
          </>
        )}
      </ModalPortal>
    </div>
  );
}
