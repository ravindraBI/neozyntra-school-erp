"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarRange,
  CheckCircle2,
  History,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Upload,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate, getPlanMeta } from "@/components/super-admin/helpers";
import { formatTimeInput } from "@/lib/school/validation";
import type {
  AcademicSessionRecord,
  SchoolAuditLogItem,
  SchoolDetails,
  SchoolSettingsRecord,
} from "@/types/school";

export type SettingsTabKey = "branding" | "sessions" | "audit";

interface SchoolSettingsViewProps {
  initialTab?: SettingsTabKey;
}

interface NoticeState {
  tone: "success" | "warning" | "error";
  message: string;
}

function formatAuditTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function summarizeDetails(details: Record<string, unknown>): string {
  const changed = [
    ...(Array.isArray(details.changed_school_fields)
      ? details.changed_school_fields
      : []),
    ...(Array.isArray(details.changed_settings_fields)
      ? details.changed_settings_fields
      : []),
    ...(Array.isArray(details.changed_fields) ? details.changed_fields : []),
  ];
  if (changed.length > 0) {
    return `Changed: ${changed.join(", ")}`;
  }
  if (typeof details.session_name === "string") {
    return `Session: ${details.session_name}`;
  }
  if (typeof details.storage_path === "string") {
    return "School logo updated";
  }
  if (typeof details.target_email === "string") {
    return `Target: ${details.target_email}`;
  }
  if (typeof details.school_code === "string") {
    return `School: ${details.school_code}`;
  }
  const keys = Object.keys(details);
  return keys.length > 0 ? keys.slice(0, 4).join(", ") : "—";
}

export function SchoolSettingsView({
  initialTab = "branding",
}: SchoolSettingsViewProps) {
  const {
    school,
    settings,
    sessions,
    profile,
    subscription,
    updateSchool,
    updateSettings,
    updateSessions,
  } = useSchoolContext();

  const isSchoolAdmin = profile.role === "school_admin";
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  // Branding & Profile form state
  const [name, setName] = useState(school.name);
  const [phone, setPhone] = useState(school.phone ?? "");
  const [address, setAddress] = useState(school.address ?? "");
  const [startTime, setStartTime] = useState(
    formatTimeInput(settings?.school_start_time)
  );
  const [endTime, setEndTime] = useState(
    formatTimeInput(settings?.school_end_time ?? "14:00:00")
  );
  const [receiptPrefix, setReceiptPrefix] = useState(
    settings?.receipt_prefix ?? "REC"
  );
  const [tcPrefix, setTcPrefix] = useState(settings?.tc_prefix ?? "TC");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Logo upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false);

  // Academic sessions state
  const [newSessionName, setNewSessionName] = useState("");
  const [newStartDate, setNewStartDate] = useState("2027-04-01");
  const [newEndDate, setNewEndDate] = useState("2028-03-31");
  const [makeCurrent, setMakeCurrent] = useState(false);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [switchingSessionId, setSwitchingSessionId] = useState<string | null>(
    null
  );

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<SchoolAuditLogItem[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logsLoadedOnce, setLogsLoadedOnce] = useState(false);

  useEffect(() => {
    setLogoPreviewFailed(false);
  }, [school.logo_url]);

  const fetchAuditLogs = useCallback(async () => {
    if (!isSchoolAdmin) return;
    setIsLoadingLogs(true);
    setLogsError(null);
    try {
      const response = await fetch("/api/school/audit-logs", {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        logs?: SchoolAuditLogItem[];
        error?: string;
      };
      if (!response.ok || !payload.logs) {
        setLogsError(
          payload.error ||
            `Failed to load audit logs (HTTP ${response.status}).`
        );
        return;
      }
      setAuditLogs(payload.logs);
      setLogsLoadedOnce(true);
    } catch (err) {
      setLogsError(
        err instanceof Error ? err.message : "Network error loading audit logs."
      );
    } finally {
      setIsLoadingLogs(false);
    }
  }, [isSchoolAdmin]);

  useEffect(() => {
    if (activeTab === "audit" && isSchoolAdmin && !logsLoadedOnce) {
      void fetchAuditLogs();
    }
  }, [activeTab, isSchoolAdmin, logsLoadedOnce, fetchAuditLogs]);

  async function handleLogoFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);

    if (!["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(file.type)) {
      setNotice({
        tone: "error",
        message: "Only PNG, JPG, and WEBP logo images are supported.",
      });
      e.target.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setNotice({
        tone: "error",
        message: "Logo image must be 2 MB or smaller.",
      });
      e.target.value = "";
      return;
    }

    setIsUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/school/logo", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json().catch(() => ({}))) as {
        logoUrl?: string;
        error?: string;
        auditWarning?: string;
      };

      if (!response.ok || !payload.logoUrl) {
        setNotice({
          tone: "error",
          message:
            payload.error || `Logo upload failed (HTTP ${response.status}).`,
        });
        return;
      }

      updateSchool({ ...school, logo_url: payload.logoUrl });
      setLogsLoadedOnce(false);
      setNotice({
        tone: payload.auditWarning ? "warning" : "success",
        message: payload.auditWarning
          ? `School logo updated. ${payload.auditWarning}`
          : "School logo uploaded and updated live across the ERP.",
      });
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while uploading logo.",
      });
    } finally {
      setIsUploadingLogo(false);
      e.target.value = "";
    }
  }

  async function handleSaveBranding(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotice(null);
    setIsSavingProfile(true);

    try {
      const response = await fetch("/api/school/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
          address: address.trim() || null,
          school_start_time: startTime,
          school_end_time: endTime,
          receipt_prefix: receiptPrefix.trim().toUpperCase(),
          tc_prefix: tcPrefix.trim().toUpperCase(),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        school?: SchoolDetails;
        settings?: SchoolSettingsRecord | null;
        error?: string;
        auditWarning?: string;
      };

      if (!response.ok || !payload.school) {
        setNotice({
          tone: "error",
          message:
            payload.error ||
            `Failed to save settings (HTTP ${response.status}).`,
        });
        return;
      }

      updateSchool(payload.school);
      if (payload.settings) {
        updateSettings(payload.settings);
        setStartTime(formatTimeInput(payload.settings.school_start_time));
        setEndTime(formatTimeInput(payload.settings.school_end_time));
        setReceiptPrefix(payload.settings.receipt_prefix);
        setTcPrefix(payload.settings.tc_prefix);
      }
      setLogsLoadedOnce(false);
      setNotice({
        tone: payload.auditWarning ? "warning" : "success",
        message: payload.auditWarning
          ? `School settings saved. ${payload.auditWarning}`
          : "School profile and settings saved successfully.",
      });
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while saving settings.",
      });
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleCreateSession(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotice(null);
    setIsCreatingSession(true);

    try {
      const response = await fetch("/api/school/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSessionName.trim(),
          start_date: newStartDate,
          end_date: newEndDate,
          is_current: makeCurrent,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        session?: AcademicSessionRecord;
        sessions?: AcademicSessionRecord[];
        error?: string;
        auditWarning?: string;
      };

      if (!response.ok || !payload.session) {
        setNotice({
          tone: "error",
          message:
            payload.error ||
            `Failed to create academic session (HTTP ${response.status}).`,
        });
        return;
      }

      if (payload.sessions) {
        updateSessions(payload.sessions);
      } else {
        updateSessions([
          payload.session,
          ...(makeCurrent
            ? sessions.map((s) => ({ ...s, is_current: false }))
            : sessions),
        ]);
      }

      setNewSessionName("");
      setMakeCurrent(false);
      setLogsLoadedOnce(false);
      setNotice({
        tone: payload.auditWarning ? "warning" : "success",
        message: payload.auditWarning
          ? `Academic session "${payload.session.name}" created. ${payload.auditWarning}`
          : `Academic session "${payload.session.name}" created.`,
      });
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while creating session.",
      });
    } finally {
      setIsCreatingSession(false);
    }
  }

  async function handleSetCurrentSession(session: AcademicSessionRecord) {
    setNotice(null);
    setSwitchingSessionId(session.id);

    try {
      const response = await fetch(`/api/school/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_current: true }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        sessions?: AcademicSessionRecord[];
        error?: string;
        auditWarning?: string;
      };

      if (!response.ok) {
        setNotice({
          tone: "error",
          message:
            payload.error ||
            `Failed to set current session (HTTP ${response.status}).`,
        });
        return;
      }

      if (payload.sessions) {
        updateSessions(payload.sessions);
      } else {
        updateSessions(
          sessions.map((s) => ({
            ...s,
            is_current: s.id === session.id,
          }))
        );
      }

      setLogsLoadedOnce(false);
      setNotice({
        tone: payload.auditWarning ? "warning" : "success",
        message: payload.auditWarning
          ? `"${session.name}" is now the current session. ${payload.auditWarning}`
          : `"${session.name}" is now set as the current academic session.`,
      });
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while switching current session.",
      });
    } finally {
      setSwitchingSessionId(null);
    }
  }

  const planMeta = getPlanMeta(school.plan_type);

  const tabs: {
    key: SettingsTabKey;
    label: string;
    icon: typeof Building2;
  }[] = [
    { key: "branding", label: "School Profile & Branding", icon: Building2 },
    { key: "sessions", label: "Academic Sessions", icon: CalendarRange },
    { key: "audit", label: "Audit Logs", icon: History },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          School Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage branding, timings, document prefixes, academic sessions, and
          activity logs for {school.name}.
        </p>
      </div>

      {!isSchoolAdmin && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            Read-only view. Only users with the{" "}
            <strong className="font-semibold">School Admin</strong> role can
            update school settings, upload logos, manage academic sessions, or
            view audit logs.
          </p>
        </div>
      )}

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : notice.tone === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {notice.tone === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          ) : notice.tone === "warning" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <p>{notice.message}</p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setNotice(null);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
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

      {/* Tab 1: School Profile & Branding */}
      {activeTab === "branding" && (
        <div className="space-y-6">
          {/* Logo Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              School Logo
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Displayed in the ERP sidebar header and future receipts/ID cards.
              PNG, JPG, or WEBP up to 2 MB.
            </p>

            <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                {school.logo_url && !logoPreviewFailed ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={school.logo_url}
                    alt={`${school.name} logo preview`}
                    onError={() => setLogoPreviewFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Building2 className="h-9 w-9 text-slate-300" />
                )}
              </div>

              <div className="space-y-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileChange}
                  disabled={!isSchoolAdmin || isUploadingLogo}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!isSchoolAdmin || isUploadingLogo}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isUploadingLogo ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      <span>
                        {school.logo_url ? "Replace Logo" : "Upload Logo"}
                      </span>
                    </>
                  )}
                </button>
                <p className="text-xs text-slate-400">
                  Recommended square image (256×256 px or larger).
                </p>
              </div>
            </div>
          </section>

          {/* Read-only Subscription Summary */}
          <section className="rounded-2xl border border-slate-200 bg-slate-100/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
              <div>
                <span className="text-slate-500">School Code:</span>{" "}
                <span className="ml-1 rounded bg-slate-900 px-2 py-0.5 font-mono font-semibold text-white">
                  {school.school_code}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Plan:</span>{" "}
                <span className="font-semibold text-slate-900">
                  {planMeta.label}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Max Students:</span>{" "}
                <span className="font-semibold text-slate-900">
                  {school.max_students.toLocaleString("en-IN")}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Valid Until:</span>{" "}
                <span className="font-semibold text-slate-900">
                  {formatShortDate(subscription.validUntilDate)}
                </span>
              </div>
            </div>
          </section>

          {/* Profile & Operational Settings Form */}
          <form
            onSubmit={handleSaveBranding}
            className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="settings-name"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  School Name
                </label>
                <input
                  id="settings-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!isSchoolAdmin || isSavingProfile}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-phone"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Official Phone Number
                </label>
                <input
                  id="settings-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={!isSchoolAdmin || isSavingProfile}
                  placeholder="+91 98765 43210"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-address"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  School Address
                </label>
                <input
                  id="settings-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={!isSchoolAdmin || isSavingProfile}
                  placeholder="Street, Area, City, State - PIN"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-start-time"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  School Start Time
                </label>
                <input
                  id="settings-start-time"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  disabled={!isSchoolAdmin || isSavingProfile}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-end-time"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  School End Time
                </label>
                <input
                  id="settings-end-time"
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  disabled={!isSchoolAdmin || isSavingProfile}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-receipt-prefix"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Fee Receipt Prefix
                </label>
                <input
                  id="settings-receipt-prefix"
                  type="text"
                  required
                  maxLength={12}
                  value={receiptPrefix}
                  onChange={(e) =>
                    setReceiptPrefix(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "")
                    )
                  }
                  disabled={!isSchoolAdmin || isSavingProfile}
                  placeholder="REC"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-tc-prefix"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Transfer Certificate (TC) Prefix
                </label>
                <input
                  id="settings-tc-prefix"
                  type="text"
                  required
                  maxLength={12}
                  value={tcPrefix}
                  onChange={(e) =>
                    setTcPrefix(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "")
                    )
                  }
                  disabled={!isSchoolAdmin || isSavingProfile}
                  placeholder="TC"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                />
              </div>
            </div>

            {isSchoolAdmin && (
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-70"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>Save Profile &amp; Settings</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Tab 2: Academic Sessions */}
      {activeTab === "sessions" && (
        <div className="space-y-6">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Existing Academic Sessions
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                One session is marked as current by default across the school
                portal.
              </p>
            </div>

            {sessions.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                No academic sessions created yet.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {sessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {session.name}
                        </span>
                        {session.is_current && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Current Session</span>
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatShortDate(session.start_date)} to{" "}
                        {formatShortDate(session.end_date)}
                      </p>
                    </div>

                    {isSchoolAdmin && !session.is_current && (
                      <button
                        type="button"
                        onClick={() => handleSetCurrentSession(session)}
                        disabled={switchingSessionId === session.id}
                        className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 sm:self-center"
                      >
                        {switchingSessionId === session.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Updating...</span>
                          </>
                        ) : (
                          <span>Set as Current Session</span>
                        )}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {isSchoolAdmin && (
            <form
              onSubmit={handleCreateSession}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Create New Academic Session
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Example: 2027-2028 (01 Apr 2027 to 31 Mar 2028).
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="session-name"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Session Name
                  </label>
                  <input
                    id="session-name"
                    type="text"
                    required
                    value={newSessionName}
                    onChange={(e) => setNewSessionName(e.target.value)}
                    disabled={isCreatingSession}
                    placeholder="2027-2028"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="session-start"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Start Date
                  </label>
                  <input
                    id="session-start"
                    type="date"
                    required
                    value={newStartDate}
                    onChange={(e) => setNewStartDate(e.target.value)}
                    disabled={isCreatingSession}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="session-end"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    End Date
                  </label>
                  <input
                    id="session-end"
                    type="date"
                    required
                    value={newEndDate}
                    onChange={(e) => setNewEndDate(e.target.value)}
                    disabled={isCreatingSession}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={makeCurrent}
                  onChange={(e) => setMakeCurrent(e.target.checked)}
                  disabled={isCreatingSession}
                  className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>Set this as the current academic session immediately</span>
              </label>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={isCreatingSession}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
                >
                  {isCreatingSession ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      <span>Create Session</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Tab 3: Audit Logs */}
      {activeTab === "audit" && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Audit Logs
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Latest 50 recorded administrative actions for {school.name}.
              </p>
            </div>
            {isSchoolAdmin && (
              <button
                type="button"
                onClick={fetchAuditLogs}
                disabled={isLoadingLogs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoadingLogs ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </button>
            )}
          </div>

          {!isSchoolAdmin ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              Audit logs are restricted to School Admin users.
            </div>
          ) : logsError ? (
            <div className="m-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p>{logsError}</p>
            </div>
          ) : isLoadingLogs && !logsLoadedOnce ? (
            <div className="flex items-center justify-center gap-2 px-6 py-12 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading audit logs...</span>
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No audit log entries recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Timestamp (IST)</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-5 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                        {formatAuditTimestamp(log.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-slate-600">
                        {log.entity_type ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">
                        {log.actor_name ?? "System"}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {summarizeDetails(log.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
