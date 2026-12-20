"use client";

import { useCallback, useEffect, useState } from "react";
import {
  IndianRupee,
  Layers,
  Lock,
  Percent,
  Receipt,
  ShieldAlert,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatINR } from "@/lib/fees/calc";
import type { FeesSummaryStats } from "@/types/fees";
import { ConcessionsTab } from "./ConcessionsTab";
import { DefaultersReceiptsTab } from "./DefaultersReceiptsTab";
import { FeeCollectionTab } from "./FeeCollectionTab";
import { FeeHeadsStructureTab } from "./FeeHeadsStructureTab";
import { GenerateDuesTab } from "./GenerateDuesTab";

export type FeesTabKey =
  | "collection"
  | "structure"
  | "generate"
  | "concessions"
  | "defaulters";

const TABS: { key: FeesTabKey; label: string; icon: typeof IndianRupee }[] = [
  { key: "collection", label: "Fee Collection", icon: IndianRupee },
  { key: "structure", label: "Fee Heads & Structure", icon: Layers },
  { key: "generate", label: "Generate Dues (Billing)", icon: Receipt },
  { key: "concessions", label: "Concessions & Discounts", icon: Percent },
  { key: "defaulters", label: "Defaulters & Receipts", icon: ShieldAlert },
];

interface FeesWorkspaceProps {
  initialTab?: FeesTabKey;
  initialSubView?: "receipts" | "defaulters";
  initialStudentId?: string | null;
}

export function FeesWorkspace({
  initialTab = "collection",
  initialSubView = "receipts",
  initialStudentId = null,
}: FeesWorkspaceProps) {
  const { activeSessionId, activeSession, profile } = useSchoolContext();
  const canAccess =
    profile.role === "school_admin" || profile.role === "accountant";

  const [activeTab, setActiveTab] = useState<FeesTabKey>(initialTab);
  // Lazily mount tabs only when visited, and keep them mounted via CSS `hidden`
  // so switching back and forth is instant with zero re-fetch spinners.
  const [visitedTabs, setVisitedTabs] = useState<Set<FeesTabKey>>(
    () => new Set([initialTab])
  );
  const [selectedStudentForCollection, setSelectedStudentForCollection] =
    useState<string | null>(initialStudentId);
  const [summary, setSummary] = useState<FeesSummaryStats | null>(null);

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
    const params = new URLSearchParams({ summaryOnly: "true" });
    if (activeSessionId) params.set("sessionId", activeSessionId);
    const res = await fetch(`/api/school/fees/dues?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as { summary?: FeesSummaryStats };
    if (data.summary) setSummary(data.summary);
  }, [activeSessionId, canAccess]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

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
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fees &amp; Receipts ERP
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Complete billing, fee collection counter, family ledger, receipts,
            and defaulter follow-up for{" "}
            <span className="font-semibold text-slate-700">
              {activeSession?.name ?? "Session"}
            </span>
            .
          </p>
        </div>

        {summary && (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs shadow-xs">
            <span className="text-slate-500">
              Collected:{" "}
              <strong className="font-mono text-emerald-700">
                {formatINR(summary.totalPaidAmount)}
              </strong>
            </span>
            <span className="h-4 w-px bg-slate-200" />
            <span className="text-slate-500">
              Pending:{" "}
              <strong className="font-mono text-rose-700">
                {formatINR(summary.totalPendingAmount)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => selectTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                active
                  ? "bg-[#0F172A] text-white shadow-xs"
                  : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {visitedTabs.has("collection") && (
        <div className={activeTab === "collection" ? "" : "hidden"}>
          <FeeCollectionTab
            initialStudentId={selectedStudentForCollection}
            onPaymentCollected={loadSummary}
          />
        </div>
      )}

      {visitedTabs.has("structure") && (
        <div className={activeTab === "structure" ? "" : "hidden"}>
          <FeeHeadsStructureTab onDataChanged={loadSummary} />
        </div>
      )}

      {visitedTabs.has("generate") && (
        <div className={activeTab === "generate" ? "" : "hidden"}>
          <GenerateDuesTab onDuesChanged={loadSummary} />
        </div>
      )}

      {visitedTabs.has("concessions") && (
        <div className={activeTab === "concessions" ? "" : "hidden"}>
          <ConcessionsTab />
        </div>
      )}

      {visitedTabs.has("defaulters") && (
        <div className={activeTab === "defaulters" ? "" : "hidden"}>
          <DefaultersReceiptsTab
            initialSubView={initialSubView}
            onCollectForStudent={(studentId) => {
              setSelectedStudentForCollection(studentId);
              selectTab("collection");
            }}
            onDataChanged={loadSummary}
          />
        </div>
      )}
    </div>
  );
}
