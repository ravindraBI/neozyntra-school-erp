"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  GraduationCap,
  IndianRupee,
  KeyRound,
  MessageCircle,
  Pencil,
  Plus,
  Power,
  Search,
  ShieldBan,
  Users,
  X,
} from "lucide-react";
import { toTitleCase } from "@/lib/format/text";
import { normalizeWhatsAppDigits, type PlanCatalogItem } from "@/types/platform";
import type {
  SchoolDirectoryItem,
  SchoolsSummaryCounts,
} from "@/types/super-admin";
import { formatShortDate, getPlanMeta, getStatusMeta } from "./helpers";

type FilterTab =
  | "all"
  | "active"
  | "trial"
  | "expiring"
  | "suspended"
  | "expired";

interface SchoolsOverviewTabProps {
  schools: SchoolDirectoryItem[];
  summary: SchoolsSummaryCounts;
  planCatalog: PlanCatalogItem[];
  onOnboard: () => void;
  onRenew: (school: SchoolDirectoryItem) => void;
  onEdit: (school: SchoolDirectoryItem) => void;
  onToggleStatus: (
    school: SchoolDirectoryItem,
    nextStatus: "suspended" | "active"
  ) => void;
  onResetPassword: (school: SchoolDirectoryItem) => void;
  onViewBilling: () => void;
}

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "trial", label: "Trial" },
  { key: "expiring", label: "Expiring Soon" },
  { key: "suspended", label: "Suspended" },
  { key: "expired", label: "Expired" },
];

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function SchoolsOverviewTab({
  schools,
  summary,
  planCatalog,
  onOnboard,
  onRenew,
  onEdit,
  onToggleStatus,
  onResetPassword,
  onViewBilling,
}: SchoolsOverviewTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");

  const filteredSchools = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return schools.filter((school) => {
      if (activeTab === "expiring") {
        const isExpiring =
          (school.effective_status === "active" ||
            school.effective_status === "trial") &&
          school.days_until_expiry >= 0 &&
          school.days_until_expiry <= 7;
        if (!isExpiring) return false;
      } else if (activeTab !== "all") {
        if (school.effective_status !== activeTab) return false;
      }

      if (!query) return true;
      const haystack = [
        school.name,
        school.school_code,
        school.phone ?? "",
        school.primary_admin?.email ?? "",
        school.primary_admin?.full_name ?? "",
        school.primary_admin?.phone ?? "",
        school.email ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [schools, searchQuery, activeTab]);

  function getTabCount(tab: FilterTab): number {
    switch (tab) {
      case "all":
        return summary.total;
      case "active":
        return summary.active;
      case "trial":
        return summary.trial;
      case "expiring":
        return summary.expiringSoon;
      case "suspended":
        return summary.suspended;
      case "expired":
        return summary.expired;
    }
  }

  function getPlanDisplayName(planKey: string): string {
    const found = planCatalog.find((c) => c.key === planKey);
    return found?.name ?? getPlanMeta(planKey).label;
  }

  function buildAdminWhatsAppHref(school: SchoolDirectoryItem): string | null {
    const phone = school.primary_admin?.phone || school.phone;
    const digits = normalizeWhatsAppDigits(phone);
    if (!digits) return null;
    const isExpired = school.days_until_expiry < 0;
    const text = isExpired
      ? `Hello ${toTitleCase(school.primary_admin?.full_name || "Admin")}, your NeoZyntra School ERP subscription for *${toTitleCase(school.name)}* (${school.school_code}) expired on ${formatShortDate(school.valid_until)}. Reply to renew and restore instant access.`
      : `Hello ${toTitleCase(school.primary_admin?.full_name || "Admin")}, greetings from NeoZyntra School ERP regarding *${toTitleCase(school.name)}* (${school.school_code}). Your current plan is valid until ${formatShortDate(school.valid_until)}. How can we assist you today?`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  return (
    <div className="space-y-5">
      {/* 5-Card Hero Bento KPI Row */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        {/* Card 1: Electric Indigo Hero Card — Platform Revenue */}
        <button
          type="button"
          onClick={onViewBilling}
          className="group relative flex flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#3B5BFD] via-[#4F46E5] to-[#5B4DF7] p-5 text-left text-white shadow-lg shadow-indigo-500/20 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-indigo-500/30 sm:col-span-2 xl:col-span-1"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/15 blur-xl"
          />
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-indigo-100">
              Platform Revenue
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="relative mt-3 text-2xl font-extrabold tracking-tight tabular-nums text-white">
            {formatInr(summary.revenueAllTime)}
          </p>
          <div className="relative mt-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-indigo-100">
            <span className="rounded-full bg-white/20 px-2 py-0.5 tabular-nums text-white">
              {formatInr(summary.revenueThisMonth)} this mo
            </span>
            <span className="opacity-85 group-hover:underline">Ledger →</span>
          </div>
        </button>

        {/* Card 2: Total Schools + Active Students */}
        <button
          type="button"
          onClick={() => setActiveTab("all")}
          className={`erp-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 ${
            activeTab === "all" ? "ring-2 ring-[#3B5BFD]/70" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Schools
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Building2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            {summary.total}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <GraduationCap className="h-3.5 w-3.5 text-indigo-500" />
            <span className="tabular-nums">
              {summary.totalStudents.toLocaleString("en-IN")} students ·{" "}
              {summary.totalTeachers.toLocaleString("en-IN")} staff
            </span>
          </p>
        </button>

        {/* Card 3: Active & Trial */}
        <button
          type="button"
          onClick={() => setActiveTab("active")}
          className={`erp-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 ${
            activeTab === "active" || activeTab === "trial"
              ? "ring-2 ring-emerald-500/70"
              : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Active &amp; Trial
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            {summary.active + summary.trial}
          </p>
          <p className="mt-1 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
            {summary.active} Active · {summary.trial} Trial
          </p>
        </button>

        {/* Card 4: Expiring in 7 Days */}
        <button
          type="button"
          onClick={() => setActiveTab("expiring")}
          className={`erp-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 ${
            activeTab === "expiring"
              ? "ring-2 ring-amber-500"
              : summary.expiringSoon > 0
                ? "border-amber-200 dark:border-amber-700/60"
                : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Expiring in 7d
            </span>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                summary.expiringSoon > 0
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-3 text-2xl font-extrabold tabular-nums ${
              summary.expiringSoon > 0
                ? "text-amber-700 dark:text-amber-300"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {summary.expiringSoon}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {summary.expiringSoon > 0
              ? "Follow up for renewal"
              : "All renewals healthy"}
          </p>
        </button>

        {/* Card 5: Suspended / Expired */}
        <button
          type="button"
          onClick={() =>
            setActiveTab(summary.suspended > 0 ? "suspended" : "expired")
          }
          className={`erp-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 ${
            activeTab === "suspended" || activeTab === "expired"
              ? "ring-2 ring-rose-500"
              : summary.locked > 0
                ? "border-rose-200 dark:border-rose-700/60"
                : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Suspended / Expired
            </span>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                summary.locked > 0
                  ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              <ShieldBan className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-3 text-2xl font-extrabold tabular-nums ${
              summary.locked > 0
                ? "text-rose-700 dark:text-rose-300"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {summary.locked}
          </p>
          <p className="mt-1 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
            {summary.suspended} Suspended · {summary.expired} Expired
          </p>
        </button>
      </section>

      {/* Tenant Directory Card */}
      <section className="erp-card overflow-hidden rounded-2xl">
        {/* Toolbar: Full-width non-truncated search + Status filter pills */}
        <div className="space-y-3 border-b border-slate-200/80 p-4 dark:border-slate-800 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by school name, code, phone, or admin email..."
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 focus:border-[#3B5BFD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3B5BFD]/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={onOnboard}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-indigo-500/25 transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>Onboard New School</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TABS.map((tab) => {
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? "bg-[#0F172A] text-white shadow-xs dark:bg-[#3B5BFD]"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {getTabCount(tab.key)}
                  </span>
                </button>
              );
            })}

            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400"
              >
                <X className="h-3 w-3" />
                Clear search
              </button>
            )}
          </div>
        </div>

        {/* Empty State */}
        {filteredSchools.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 dark:bg-indigo-950/50">
              <Building2 className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
              {schools.length === 0
                ? "No schools onboarded yet"
                : "No schools match your filters"}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {schools.length === 0
                ? "Onboard your first tenant to start tracking subscriptions and revenue."
                : "Try clearing the search query or picking another status pill."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm dark:divide-slate-800">
                <thead className="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900/70 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">
                      School Tenant
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Primary Admin
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Live Usage Quota
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Plan &amp; Valid Until
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/80 dark:bg-[#111827]">
                  {filteredSchools.map((school) => {
                    const planMeta = getPlanMeta(school.plan_type);
                    const statusMeta = getStatusMeta(school.effective_status);
                    const isLocked =
                      school.effective_status === "suspended" ||
                      school.effective_status === "expired";
                    const isDateExpired = school.days_until_expiry < 0;
                    const isExpiringSoon =
                      !isDateExpired &&
                      school.days_until_expiry <= 7 &&
                      (school.effective_status === "active" ||
                        school.effective_status === "trial");
                    const quotaPct =
                      school.max_students > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (school.student_count / school.max_students) * 100
                            )
                          )
                        : 0;
                    const waHref = buildAdminWhatsAppHref(school);

                    return (
                      <tr
                        key={school.id}
                        className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        {/* School */}
                        <td className="px-5 py-4 align-top">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {toTitleCase(school.name)}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="inline-flex rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-indigo-600">
                              {school.school_code}
                            </span>
                            {school.current_session && (
                              <span className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                                {school.current_session.name}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Admin */}
                        <td className="px-4 py-4 align-top">
                          {school.primary_admin ? (
                            <div>
                              <p className="font-semibold text-slate-800 dark:text-slate-100">
                                {toTitleCase(school.primary_admin.full_name)}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {school.primary_admin.email}
                              </p>
                              {(school.primary_admin.phone || school.phone) && (
                                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                  {school.primary_admin.phone || school.phone}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs italic text-slate-400">
                              No admin linked
                            </span>
                          )}
                        </td>

                        {/* Live Quota Progress Bar */}
                        <td className="min-w-[180px] px-4 py-4 align-top">
                          <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                            <span className="text-slate-900 dark:text-white">
                              {school.student_count.toLocaleString("en-IN")} /{" "}
                              {school.max_students.toLocaleString("en-IN")}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {quotaPct}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <div
                              className={`h-full rounded-full transition-all ${
                                quotaPct >= 95
                                  ? "bg-rose-500"
                                  : quotaPct >= 80
                                    ? "bg-amber-500"
                                    : "bg-gradient-to-r from-[#3B5BFD] to-emerald-500"
                              }`}
                              style={{ width: `${quotaPct}%` }}
                            />
                          </div>
                          <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <Users className="h-3 w-3" />
                            <span className="tabular-nums">
                              {school.teacher_count} teachers active
                            </span>
                          </p>
                        </td>

                        {/* Plan & Valid Until */}
                        <td className="px-4 py-4 align-top">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${planMeta.className}`}
                          >
                            {getPlanDisplayName(school.plan_type)}
                          </span>
                          <p
                            className={`mt-1.5 text-xs font-bold tabular-nums ${
                              isDateExpired
                                ? "text-rose-600 dark:text-rose-400"
                                : isExpiringSoon
                                  ? "text-amber-700 dark:text-amber-400"
                                  : "text-slate-800 dark:text-slate-200"
                            }`}
                          >
                            {formatShortDate(school.valid_until)}
                          </p>
                          <p
                            className={`text-[11px] font-medium tabular-nums ${
                              isDateExpired
                                ? "text-rose-600 dark:text-rose-400"
                                : isExpiringSoon
                                  ? "text-amber-700 dark:text-amber-400"
                                  : "text-slate-400"
                            }`}
                          >
                            {isDateExpired
                              ? `Expired ${Math.abs(school.days_until_expiry)}d ago`
                              : school.days_until_expiry === 0
                                ? "Expires today"
                                : `${school.days_until_expiry}d left`}
                          </p>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-4 align-top">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusMeta.badgeClass}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                            />
                            <span>{statusMeta.label}</span>
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-4 text-right align-top">
                          <div className="inline-flex max-w-[270px] flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onRenew(school)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#3B5BFD] px-2.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#314de0]"
                            >
                              <IndianRupee className="h-3 w-3" />
                              <span>Renew</span>
                            </button>

                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noreferrer"
                                title="WhatsApp school admin"
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200 transition hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-800"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>WA</span>
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => onEdit(school)}
                              title="Edit school & plan"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onToggleStatus(
                                  school,
                                  isLocked ? "active" : "suspended"
                                )
                              }
                              title={
                                isLocked
                                  ? "Activate school access"
                                  : "Suspend school access"
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                isLocked
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                              <span>{isLocked ? "Activate" : "Suspend"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onResetPassword(school)}
                              title="Reset admin password"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>PW</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="grid gap-3 p-3.5 lg:hidden">
              {filteredSchools.map((school) => {
                const statusMeta = getStatusMeta(school.effective_status);
                const isLocked =
                  school.effective_status === "suspended" ||
                  school.effective_status === "expired";
                const quotaPct =
                  school.max_students > 0
                    ? Math.min(
                        100,
                        Math.round(
                          (school.student_count / school.max_students) * 100
                        )
                      )
                    : 0;
                const waHref = buildAdminWhatsAppHref(school);

                return (
                  <div
                    key={school.id}
                    className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0F172A]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {toTitleCase(school.name)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-indigo-600">
                            {school.school_code}
                          </span>
                          <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                            {getPlanDisplayName(school.plan_type)}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                        />
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <p className="font-semibold">
                        {toTitleCase(
                          school.primary_admin?.full_name || "No admin"
                        )}
                      </p>
                      <p className="truncate text-slate-500 dark:text-slate-400">
                        {school.primary_admin?.email || "—"}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        <span>
                          {school.student_count} / {school.max_students} students
                          · {school.teacher_count} staff
                        </span>
                        <span>{formatShortDate(school.valid_until)}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#3B5BFD] to-emerald-500"
                          style={{ width: `${quotaPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onRenew(school)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#3B5BFD] px-3 py-2 text-xs font-bold text-white"
                      >
                        <IndianRupee className="h-3.5 w-3.5" />
                        Renew
                      </button>
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WA
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(school)}
                        className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleStatus(
                            school,
                            isLocked ? "active" : "suspended"
                          )
                        }
                        className={`inline-flex items-center justify-center rounded-xl border px-3 py-2 text-xs font-semibold ${
                          isLocked
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-rose-200 bg-rose-50 text-rose-700"
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetPassword(school)}
                        className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
