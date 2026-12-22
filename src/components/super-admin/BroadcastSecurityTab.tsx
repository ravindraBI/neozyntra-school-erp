"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import {
  KeyRound,
  Loader2,
  Megaphone,
  Save,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { toTitleCase } from "@/lib/format/text";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import type {
  PlatformLogsResponse,
  PlatformSettings,
} from "@/types/platform";
import type { SchoolDirectoryItem } from "@/types/super-admin";

interface BroadcastSecurityTabProps {
  settings: PlatformSettings;
  schools: SchoolDirectoryItem[];
  onSaved: (next: PlatformSettings, msg: string) => void;
  onError: (msg: string) => void;
  onSuccessMsg: (msg: string) => void;
}

function formatDateTimeIst(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function BroadcastSecurityTab({
  settings,
  schools,
  onSaved,
  onError,
  onSuccessMsg,
}: BroadcastSecurityTabProps) {
  const [banner, setBanner] = useState(settings.announcement_banner);
  const [active, setActive] = useState(settings.announcement_active);
  const [savingBanner, setSavingBanner] = useState(false);

  const [schoolFilter, setSchoolFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPw, setChangingPw] = useState(false);

  useEffect(() => {
    setBanner(settings.announcement_banner);
    setActive(settings.announcement_active);
  }, [settings.announcement_banner, settings.announcement_active]);

  const query = new URLSearchParams({
    page: String(page),
    pageSize: "20",
  });
  if (schoolFilter !== "all") query.set("schoolId", schoolFilter);
  if (actionFilter !== "all") query.set("action", actionFilter);

  const { data: logsData, isLoading: logsLoading } =
    useSWR<PlatformLogsResponse>(`/api/super-admin/logs?${query.toString()}`);

  async function handleSaveBanner(e: React.FormEvent) {
    e.preventDefault();
    setSavingBanner(true);
    try {
      const res = await fetch("/api/super-admin/platform-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          announcement_banner: banner.trim(),
          announcement_active: active,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        settings?: PlatformSettings;
        error?: string;
      };
      if (!res.ok || !payload.settings) {
        onError(payload.error || "Failed to update global announcement.");
        return;
      }
      onSaved(
        payload.settings,
        active
          ? "Global announcement banner is now LIVE across all schools."
          : "Global announcement banner hidden."
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setSavingBanner(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      onError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      onError("Passwords do not match.");
      return;
    }
    setChangingPw(true);
    try {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        onError(error.message);
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      onSuccessMsg("Super Admin password updated successfully.");
    } finally {
      setChangingPw(false);
    }
  }

  const logs = logsData?.logs ?? [];
  const total = logsData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Global Announcement Banner */}
        <section className="erp-card space-y-4 rounded-2xl p-5 xl:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                <Megaphone className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Global School Announcement Banner
                </h2>
                <p className="text-xs text-slate-500">
                  Shown as a dismissible top strip inside every school dashboard.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveBanner} className="space-y-3.5">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-700 dark:bg-slate-900/50">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Display Banner Across All Schools
              </span>
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 accent-[#3B5BFD]"
              />
            </label>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Announcement Message
              </label>
              <textarea
                rows={3}
                maxLength={400}
                value={banner}
                onChange={(e) => setBanner(e.target.value)}
                placeholder="e.g., New Android App v1.1 is now live! Visit About ERP → Download Android App."
                className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
              <p className="mt-1 text-right text-[10px] tabular-nums text-slate-400">
                {banner.length} / 400
              </p>
            </div>

            {active && banner.trim() && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-medium text-indigo-900">
                <strong>Preview:</strong> {banner.trim()}
              </div>
            )}

            <button
              type="submit"
              disabled={savingBanner}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] px-4 py-2 text-xs font-bold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 disabled:opacity-70"
            >
              {savingBanner ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Announcement
            </button>
          </form>
        </section>

        {/* Change Super Admin Password */}
        <section className="erp-card space-y-4 rounded-2xl p-5 xl:col-span-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Change Super Admin Password
              </h2>
              <p className="text-xs text-slate-500">
                Rotate your root platform password regularly.
              </p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={changingPw}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-70 dark:bg-[#3B5BFD]"
            >
              {changingPw ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              Update My Password
            </button>
          </form>
        </section>
      </div>

      {/* Platform Activity Audit Logs */}
      <section className="erp-card overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-[#3B5BFD]" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Recent Platform &amp; Tenant Activity Logs
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={schoolFilter}
              onChange={(e) => {
                setSchoolFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Scopes</option>
              <option value="platform">Platform-Level Only</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {toTitleCase(s.name)} ({s.school_code})
                </option>
              ))}
            </select>

            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Actions</option>
              {(logsData?.availableActions ?? []).map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>
        </div>

        {logsLoading && !logsData ? (
          <div className="flex items-center justify-center py-12 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#3B5BFD]" />
            Loading audit trail...
          </div>
        ) : logs.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-500">
            No audit log entries found for the selected filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs dark:divide-slate-800">
              <thead className="bg-slate-50/90 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900/70">
                <tr>
                  <th className="px-5 py-3">Time (IST)</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Tenant</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-5 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/80 dark:bg-[#111827]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-5 py-3 font-medium tabular-nums text-slate-600">
                      {formatDateTimeIst(log.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#3B5BFD]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {log.school_code ? (
                        <span className="font-semibold">
                          {toTitleCase(log.school_name ?? "")}{" "}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({log.school_code})
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Platform</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {log.actor_name || log.actor_email || "System"}
                    </td>
                    <td className="max-w-xs truncate px-5 py-3 font-mono text-[10px] text-slate-500">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
          <span className="tabular-nums">
            Showing {logs.length} of {total} logs · Page {page} / {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
