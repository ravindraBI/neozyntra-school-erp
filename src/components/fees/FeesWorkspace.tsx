"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Clock,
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
import { FeeHeadsStructureTab } from "./FeeHeadsStructureTab";
import { GenerateDuesTab } from "./GenerateDuesTab";

type FeesTabKey =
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

export function FeesWorkspace() {
  const { activeSessionId, activeSession, profile } = useSchoolContext();
  const canAccess =
    profile.role === "school_admin" || profile.role === "accountant";

  const [activeTab, setActiveTab] = useState<FeesTabKey>("structure");
  const [summary, setSummary] = useState<FeesSummaryStats | null>(null);

  const loadSummary = useCallback(async () => {
    if (!canAccess) return;
    const qs = activeSessionId
      ? `?sessionId=${encodeURIComponent(activeSessionId)}`
      : "";
    const res = await fetch(`/api/school/fees/dues${qs}`, { cache: "no-store" });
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
            Fee heads, class-wise structures, concessions, and bulk demand
            generation for session{" "}
            <span className="font-semibold text-slate-700">
              {activeSession?.name ?? "Not set"}
            </span>
            .
          </p>
        </div>

        {summary && (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs shadow-xs">
            <span className="text-slate-500">
              Pending Dues:{" "}
              <strong className="text-slate-900">{summary.pendingCount}</strong>
            </span>
            <span className="h-4 w-px bg-slate-200" />
            <span className="text-slate-500">
              Balance:{" "}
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
              onClick={() => setActiveTab(tab.key)}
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

      {/* Tab 1: Fee Collection Placeholder */}
      {activeTab === "collection" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex max-w-md flex-col items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200">
              <Clock className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Collection Counter &amp; PDF Receipts unlock in next step
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Your generated fee dues are already live and ready for collection.
            </p>
            <div className="mt-5 grid w-full grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Pending Dues</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {summary?.pendingCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-slate-500">Pending Amount</p>
                <p className="mt-1 font-mono text-xl font-bold text-rose-700">
                  {formatINR(summary?.totalPendingAmount ?? 0)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("generate")}
              className="mt-5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Go to Generate Dues (Billing)
            </button>
          </div>
        </section>
      )}

      {activeTab === "structure" && (
        <FeeHeadsStructureTab onDataChanged={loadSummary} />
      )}

      {activeTab === "generate" && (
        <GenerateDuesTab onDuesChanged={loadSummary} />
      )}

      {activeTab === "concessions" && <ConcessionsTab />}

      {/* Tab 5: Defaulters & Receipts Placeholder */}
      {activeTab === "defaulters" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex max-w-md flex-col items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-200">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Defaulters &amp; Receipt Register unlock in next step
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Overdue defaulter filtering, WhatsApp fee reminders, and
              printable/cancelled receipt registers arrive in Phase 2B Part 2.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
