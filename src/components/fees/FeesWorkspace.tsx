"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  CalendarClock,
  FileText,
  Layers,
  Lock,
  Receipt,
  SearchCheck,
  Users,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatINR } from "@/lib/fees/calc";
import type { FeesSummaryStats } from "@/types/fees";
import { ConcessionsTab } from "./ConcessionsTab";
import { DefaultersReceiptsTab } from "./DefaultersReceiptsTab";
import { EodSlipAuditTab } from "./EodSlipAuditTab";
import { FamilyLedgerTab } from "./FamilyLedgerTab";
import { FeeCollectionTab } from "./FeeCollectionTab";
import { FeeHeadsStructureTab } from "./FeeHeadsStructureTab";
import { GenerateDuesTab } from "./GenerateDuesTab";
import { ReceiptsRefundsTab } from "./ReceiptsRefundsTab";
import { SessionRolloverModal } from "./SessionRolloverModal";

export type FeesTabKey = "family" | "receipts" | "eod" | "structure";
export type StructureSubTabKey =
  | "heads"
  | "generate"
  | "concessions"
  | "defaulters";

const TABS: { key: FeesTabKey; label: string; icon: typeof Users }[] = [
  { key: "family", label: "Family Ledger & Collect", icon: Users },
  { key: "receipts", label: "Receipts & Refunds", icon: Receipt },
  { key: "eod", label: "EOD & Slip Audit", icon: SearchCheck },
  { key: "structure", label: "Fee Structure & Dues", icon: Layers },
];

interface FeesWorkspaceProps {
  initialTab?: FeesTabKey;
  initialStructureSubTab?: StructureSubTabKey;
  initialCounterMode?: "family" | "student";
  initialStudentId?: string | null;
}

export function FeesWorkspace({
  initialTab = "family",
  initialStructureSubTab = "heads",
  initialCounterMode = "family",
  initialStudentId = null,
}: FeesWorkspaceProps) {
  const { activeSessionId, activeSession, profile } = useSchoolContext();
  const canAccess =
    profile.role === "school_admin" || profile.role === "accountant";
  const isSchoolAdmin = profile.role === "school_admin";

  const [activeTab, setActiveTab] = useState<FeesTabKey>(initialTab);
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [counterMode, setCounterMode] = useState<"family" | "student">(
    initialStudentId ? "student" : initialCounterMode
  );
  const [structureSubTab, setStructureSubTab] =
    useState<StructureSubTabKey>(initialStructureSubTab);
  const [visitedTabs, setVisitedTabs] = useState<Set<FeesTabKey>>(
    () => new Set([initialTab])
  );
  const [selectedStudentForCollection, setSelectedStudentForCollection] =
    useState<string | null>(initialStudentId);

  const summaryKey = canAccess
    ? `/api/school/fees/dues?summaryOnly=true${
        activeSessionId ? `&sessionId=${encodeURIComponent(activeSessionId)}` : ""
      }`
    : null;
  const {
    data: summaryRes,
    isLoading: summaryLoading,
    error: summaryError,
    mutate: mutateSummary,
  } = useSWR<{
    summary?: FeesSummaryStats;
  }>(summaryKey);
  const summary = summaryRes?.summary ?? null;

  const selectTab = useCallback((tab: FeesTabKey) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const loadSummary = useCallback(async () => {
    if (!canAccess) return;
    await mutateSummary();
  }, [canAccess, mutateSummary]);

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <h1 className="text-base font-semibold">Access Restricted</h1>
            <p className="mt-1 text-sm text-amber-800">
              Fees &amp; Receipts is restricted to School Admin and Accountant
              accounts.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3.5 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Pinned Zone */}
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] pb-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-2xl">
            Enterprise Fees &amp; Family Ledger
          </h1>
          <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA] sm:text-sm">
            Combined FIFO collection, split Cash + Online receipts, slip audit,
            refunds &amp; billing for{" "}
            <span className="font-semibold text-[#171717] dark:text-[#E5E5E5]">
              {activeSession?.name ?? "Session"}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs shadow-[var(--shadow-card)]"
            title="Current session student fee dues only (all statuses, before family-level concessions & old arrears)"
          >
            <span className="text-[#737373] dark:text-[#A1A1AA]">
              Session Collected:{" "}
              {summaryLoading && !summary ? (
                <SkeletonBar className="h-3.5 w-16 align-middle" />
              ) : summaryError && !summary ? (
                "—"
              ) : (
                <strong className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {formatINR(summary?.totalPaidAmount ?? 0)}
                </strong>
              )}
            </span>
            <span className="h-4 w-px bg-[var(--border)]" />
            <span className="text-[#737373] dark:text-[#A1A1AA]">
              Session Dues Pending:{" "}
              {summaryLoading && !summary ? (
                <SkeletonBar className="h-3.5 w-16 align-middle" />
              ) : summaryError && !summary ? (
                "—"
              ) : (
                <strong className="font-mono font-semibold text-rose-700 tabular-nums dark:text-rose-400">
                  {formatINR(summary?.totalPendingAmount ?? 0)}
                </strong>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Primary Tab Bar */}
      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-card)]">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => selectTab(tab.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                active
                  ? "nz-accent-btn shadow-xs"
                  : "text-[#52525B] hover:bg-[var(--surface-muted)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
              }`}
            >
              <Icon className="h-4 w-4 stroke-[1.75]" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
      </div>

      {/* Scrollable Workspace Content */}
      <div className="sidebar-scroll min-h-0 flex-1 space-y-4 lg:overflow-y-auto lg:pr-1">

      {/* TAB 1: Family Ledger & Collect (with 1-click Single-Student counter toggle) */}
      {visitedTabs.has("family") && (
        <div className={activeTab === "family" ? "space-y-4" : "hidden"}>
          {counterMode === "family" ? (
            <FamilyLedgerTab
              onDataChanged={loadSummary}
              onSwitchToSingleStudent={() => setCounterMode("student")}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs">
                <span className="font-medium text-indigo-900">
                  Single-Student Itemized Fee Counter (supports Split Cash + Online &amp; Physical Slip No.)
                </span>
                <button
                  type="button"
                  onClick={() => setCounterMode("family")}
                  className="rounded-lg bg-white px-3 py-1 font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-100"
                >
                  ← Back to Family Ledger
                </button>
              </div>
              <FeeCollectionTab
                initialStudentId={selectedStudentForCollection}
                onPaymentCollected={loadSummary}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Receipts & Refunds */}
      {visitedTabs.has("receipts") && (
        <div className={activeTab === "receipts" ? "" : "hidden"}>
          <ReceiptsRefundsTab onDataChanged={loadSummary} />
        </div>
      )}

      {/* TAB 3: EOD & Slip Audit */}
      {visitedTabs.has("eod") && (
        <div className={activeTab === "eod" ? "" : "hidden"}>
          <EodSlipAuditTab />
        </div>
      )}

      {/* TAB 4: Fee Structure & Dues */}
      {visitedTabs.has("structure") && (
        <div className={activeTab === "structure" ? "space-y-4" : "hidden"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1">
              {(
                [
                  { id: "heads", label: "Fee Heads & Structure" },
                  { id: "generate", label: "Generate Dues (Billing)" },
                  { id: "concessions", label: "Concessions & Discounts" },
                  { id: "defaulters", label: "Student Defaulters" },
                ] as { id: StructureSubTabKey; label: string }[]
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setStructureSubTab(sub.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    structureSubTab === sub.id
                      ? "bg-[#0F172A] text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSchoolAdmin && (
                <button
                  type="button"
                  onClick={() => setRolloverOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <CalendarClock className="h-4 w-4 text-amber-600" />
                  End-of-Year Fee Rollover
                </button>
              )}
              <Link
                href={`/dashboard/fees/defaulters-print${
                  activeSessionId
                    ? `?sessionId=${encodeURIComponent(activeSessionId)}`
                    : ""
                }`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <FileText className="h-4 w-4" />
                Defaulter Call Sheet PDF
              </Link>
            </div>
          </div>

          {structureSubTab === "heads" && (
            <FeeHeadsStructureTab onDataChanged={loadSummary} />
          )}
          {structureSubTab === "generate" && (
            <GenerateDuesTab onDuesChanged={loadSummary} />
          )}
          {structureSubTab === "concessions" && <ConcessionsTab />}
          {structureSubTab === "defaulters" && (
            <DefaultersReceiptsTab
              initialSubView="defaulters"
              onCollectForStudent={(studentId) => {
                setSelectedStudentForCollection(studentId);
                setCounterMode("student");
                selectTab("family");
              }}
              onDataChanged={loadSummary}
            />
          )}
        </div>
      )}
      </div>
      <SessionRolloverModal
        open={rolloverOpen}
        onClose={() => setRolloverOpen(false)}
        onCompleted={loadSummary}
      />
    </div>
  );
}
