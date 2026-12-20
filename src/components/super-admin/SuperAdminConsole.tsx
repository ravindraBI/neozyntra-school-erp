"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  KeyRound,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldBan,
  Users,
  X,
} from "lucide-react";
import type {
  SchoolDirectoryItem,
  SchoolsListResponse,
  SchoolsSummaryCounts,
} from "@/types/super-admin";
import { ConfirmStatusModal } from "./ConfirmStatusModal";
import { EditSchoolModal } from "./EditSchoolModal";
import { formatShortDate, getPlanMeta, getStatusMeta } from "./helpers";
import { OnboardSchoolModal } from "./OnboardSchoolModal";
import { ResetPasswordModal } from "./ResetPasswordModal";

type FilterTab = "all" | "active" | "trial" | "suspended" | "expired";

interface SuperAdminConsoleProps {
  initialData: SchoolsListResponse;
  superAdminName: string;
}

interface NoticeBanner {
  tone: "success" | "warning" | "error";
  message: string;
}

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "trial", label: "Trial" },
  { key: "suspended", label: "Suspended" },
  { key: "expired", label: "Expired" },
];

export function SuperAdminConsole({
  initialData,
  superAdminName,
}: SuperAdminConsoleProps) {
  const [schools, setSchools] = useState<SchoolDirectoryItem[]>(
    initialData.schools
  );
  const [summary, setSummary] = useState<SchoolsSummaryCounts>(
    initialData.summary
  );
  const [today, setToday] = useState<string>(initialData.today);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [expiringOnly, setExpiringOnly] = useState(false);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);

  const [onboardOpen, setOnboardOpen] = useState(false);
  const [editingSchool, setEditingSchool] =
    useState<SchoolDirectoryItem | null>(null);
  const [resettingSchool, setResettingSchool] =
    useState<SchoolDirectoryItem | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    school: SchoolDirectoryItem;
    nextStatus: "suspended" | "active";
  } | null>(null);

  async function refreshSchools() {
    setIsRefreshing(true);
    try {
      const response = await fetch("/api/super-admin/schools", {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as Partial<
        SchoolsListResponse & { error?: string }
      >;
      if (!response.ok || !payload.schools || !payload.summary) {
        setNotice({
          tone: "error",
          message:
            payload.error ||
            `Failed to refresh schools list (HTTP ${response.status}).`,
        });
        return;
      }
      setSchools(payload.schools);
      setSummary(payload.summary);
      if (payload.today) setToday(payload.today);
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while refreshing schools.",
      });
    } finally {
      setIsRefreshing(false);
    }
  }

  function showNotice(
    tone: NoticeBanner["tone"],
    message: string,
    auditWarning?: string
  ) {
    if (auditWarning) {
      setNotice({ tone: "warning", message: `${message} ${auditWarning}` });
    } else {
      setNotice({ tone, message });
    }
  }

  const filteredSchools = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return schools.filter((school) => {
      if (expiringOnly) {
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
        school.primary_admin?.email ?? "",
        school.primary_admin?.full_name ?? "",
        school.email ?? "",
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [schools, searchQuery, activeTab, expiringOnly]);

  function getTabCount(tab: FilterTab): number {
    switch (tab) {
      case "all":
        return summary.total;
      case "active":
        return summary.active;
      case "trial":
        return summary.trial;
      case "suspended":
        return summary.suspended;
      case "expired":
        return summary.expired;
    }
  }

  const kpiCards = [
    {
      label: "Total Schools",
      value: summary.total,
      subtext: "All onboarded tenants",
      icon: Building2,
      iconClass: "bg-slate-100 text-slate-700 ring-slate-200",
      activeRing:
        activeTab === "all" && !expiringOnly ? "ring-2 ring-slate-900" : "",
      onClick: () => {
        setExpiringOnly(false);
        setActiveTab("all");
      },
    },
    {
      label: "Active / Trial",
      value: summary.active + summary.trial,
      subtext: `${summary.active} Active · ${summary.trial} Trial`,
      icon: CheckCircle2,
      iconClass: "bg-emerald-50 text-emerald-600 ring-emerald-200",
      activeRing: activeTab === "active" && !expiringOnly ? "ring-2 ring-emerald-600" : "",
      onClick: () => {
        setExpiringOnly(false);
        setActiveTab("active");
      },
    },
    {
      label: "Expiring in 7 Days",
      value: summary.expiringSoon,
      subtext: "Renewal follow-up needed",
      icon: CalendarClock,
      iconClass: "bg-amber-50 text-amber-600 ring-amber-200",
      activeRing: expiringOnly ? "ring-2 ring-amber-500" : "",
      onClick: () => {
        setExpiringOnly((prev) => !prev);
        setActiveTab("all");
      },
    },
    {
      label: "Suspended / Expired",
      value: summary.locked,
      subtext: `${summary.suspended} Suspended · ${summary.expired} Expired`,
      icon: ShieldBan,
      iconClass: "bg-rose-50 text-rose-600 ring-rose-200",
      activeRing:
        activeTab === "suspended" && !expiringOnly ? "ring-2 ring-rose-600" : "",
      onClick: () => {
        setExpiringOnly(false);
        setActiveTab(summary.suspended > 0 ? "suspended" : "expired");
      },
    },
  ];

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      {/* Page Title Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Super Admin Control Room
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Signed in as{" "}
            <span className="font-medium text-slate-700">{superAdminName}</span>{" "}
            · Manage school tenants, subscriptions, and admin access.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={refreshSchools}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setOnboardOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
          >
            <Plus className="h-4 w-4" />
            <span>Onboard New School</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : notice.tone === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {notice.tone === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            ) : notice.tone === "warning" ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <p>{notice.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="rounded-md p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className={`group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition hover:border-slate-300 hover:shadow-sm ${card.activeRing}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </span>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ring-inset ${card.iconClass}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{card.subtext}</p>
            </button>
          );
        })}
      </section>

      {/* Main Directory Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* Toolbar */}
        <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TABS.map((tab) => {
              const isSelected = !expiringOnly && activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setExpiringOnly(false);
                    setActiveTab(tab.key);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? "bg-[#0F172A] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-600"
                    }`}
                  >
                    {getTabCount(tab.key)}
                  </span>
                </button>
              );
            })}

            {expiringOnly && (
              <button
                type="button"
                onClick={() => setExpiringOnly(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <span>Expiring ≤ 7d</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search school name, code, or admin email..."
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>
        </div>

        {/* Schools Table */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3.5">
                  School
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Admin
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Session
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Plan &amp; Limit
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Valid Until
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Status
                </th>
                <th scope="col" className="px-5 py-3.5 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredSchools.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                        <Building2 className="h-6 w-6" />
                      </div>
                      <p className="mt-3 text-sm font-semibold text-slate-900">
                        {schools.length === 0
                          ? "No schools onboarded yet"
                          : "No schools match your filters"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {schools.length === 0
                          ? "Click “Onboard New School” to provision your first school tenant in one click."
                          : "Try clearing the search box or switching status filter tabs."}
                      </p>
                      {schools.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setOnboardOpen(true)}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Onboard New School</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredSchools.map((school) => {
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

                  return (
                    <tr
                      key={school.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      {/* School */}
                      <td className="px-5 py-4 align-top">
                        <p className="font-semibold text-slate-900">
                          {school.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="inline-flex rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                            {school.school_code}
                          </span>
                          {school.phone && (
                            <span className="text-xs text-slate-500">
                              {school.phone}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Admin */}
                      <td className="px-4 py-4 align-top">
                        {school.primary_admin ? (
                          <div>
                            <p className="font-medium text-slate-900">
                              {school.primary_admin.full_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {school.primary_admin.email}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs italic text-slate-400">
                            No admin linked
                          </span>
                        )}
                      </td>

                      {/* Session */}
                      <td className="px-4 py-4 align-top">
                        {school.current_session ? (
                          <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {school.current_session.name}
                          </span>
                        ) : (
                          <span className="text-xs italic text-slate-400">
                            Not set
                          </span>
                        )}
                      </td>

                      {/* Plan & Student Limit */}
                      <td className="px-4 py-4 align-top">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${planMeta.className}`}
                        >
                          {planMeta.label}
                        </span>
                        <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                          <Users className="h-3 w-3 text-slate-400" />
                          <span>
                            {school.max_students.toLocaleString("en-IN")} max
                          </span>
                        </p>
                      </td>

                      {/* Valid Until */}
                      <td className="px-4 py-4 align-top">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                            isDateExpired
                              ? "border border-red-200 bg-red-50 text-red-700"
                              : isExpiringSoon
                                ? "border border-amber-200 bg-amber-50 text-amber-800"
                                : "text-slate-800"
                          }`}
                        >
                          {formatShortDate(school.valid_until)}
                        </span>
                        <p
                          className={`mt-1 text-[11px] font-medium ${
                            isDateExpired
                              ? "text-red-600"
                              : isExpiringSoon
                                ? "text-amber-700"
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
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                          />
                          <span>{statusMeta.label}</span>
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-right align-top">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setStatusTarget({
                                school,
                                nextStatus: isLocked ? "active" : "suspended",
                              })
                            }
                            title={
                              isLocked
                                ? "Activate school access"
                                : "Suspend school access (kill switch)"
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
                            onClick={() => setEditingSchool(school)}
                            title="Edit plan or extend validity"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setResettingSchool(school)}
                            title="Reset primary admin password"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Reset PW</span>
                          </button>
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

      {/* Modals */}
      <OnboardSchoolModal
        open={onboardOpen}
        today={today}
        onClose={() => setOnboardOpen(false)}
        onSuccess={async (newSchool, auditWarning) => {
          showNotice(
            "success",
            `Onboarded ${newSchool.name} (${newSchool.school_code}).`,
            auditWarning
          );
          await refreshSchools();
        }}
      />

      <EditSchoolModal
        school={editingSchool}
        today={today}
        onClose={() => setEditingSchool(null)}
        onSaved={async (msg, auditWarning) => {
          showNotice("success", msg, auditWarning);
          await refreshSchools();
        }}
      />

      <ResetPasswordModal
        school={resettingSchool}
        onClose={() => setResettingSchool(null)}
        onSuccess={(msg, auditWarning) => {
          showNotice("success", msg, auditWarning);
        }}
      />

      <ConfirmStatusModal
        school={statusTarget?.school ?? null}
        targetStatus={statusTarget?.nextStatus ?? null}
        today={today}
        onClose={() => setStatusTarget(null)}
        onEditInstead={(school) => setEditingSchool(school)}
        onConfirmed={async (msg, auditWarning) => {
          showNotice("success", msg, auditWarning);
          await refreshSchools();
        }}
      />
    </main>
  );
}
