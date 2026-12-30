"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Lock,
  ScrollText,
  Search,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";

interface LogEntry {
  id: string;
  action: string;
  entity_type: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor_name: string;
  actor_role: string | null;
}

function formatIstTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function summarizeLogEvent(log: LogEntry): string {
  const d = log.details ?? {};
  const parts: string[] = [];
  const labelAction = log.action
    .replace(/[_.]+/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

  const candidateKeys = [
    "student_name",
    "studentName",
    "full_name",
    "teacher_name",
    "name",
    "title",
    "receipt_no",
    "receiptNo",
    "tc_number",
    "tcNumber",
    "family_code",
    "class_label",
    "admission_no",
    "emp_code",
    "email",
  ];
  for (const key of candidateKeys) {
    const val = d[key];
    if (typeof val === "string" && val.trim()) {
      parts.push(val.trim());
      if (parts.length >= 2) break;
    }
  }
  const amount = d["amount"] ?? d["total_amount"] ?? d["paid_amount"];
  if (typeof amount === "number" && Number.isFinite(amount)) {
    parts.push(`₹${amount.toLocaleString("en-IN")}`);
  }
  const reason = d["reason"] ?? d["reinstate_reason"] ?? d["remarks"];
  if (typeof reason === "string" && reason.trim() && parts.length < 3) {
    parts.push(reason.trim().slice(0, 60));
  }
  if (parts.length > 0) {
    return `${labelAction}: ${parts.join(" · ")}`;
  }
  if (log.entity_type) {
    return `${labelAction} on ${log.entity_type.replace(/[_.]+/g, " ")}`;
  }
  return labelAction;
}

export function AuditLogsViewer() {
  const { profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [actionFilter, setActionFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (actionFilter !== "all") params.set("action", actionFilter);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/school/logs?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        logs?: LogEntry[];
        actions?: string[];
        total?: number;
        error?: string;
      };
      if (!res.ok || !json.logs) {
        setError(json.error || "Failed to load audit logs.");
        return;
      }
      setLogs(json.logs);
      setTotal(json.total ?? 0);
      if (json.actions && json.actions.length > 0) {
        setActions(json.actions);
      }
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, page, actionFilter, from, to, search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadLogs(), 200);
    return () => window.clearTimeout(t);
  }, [loadLogs]);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-500/10 p-6 text-amber-900 dark:border-amber-500/25 dark:text-amber-300">
        <Lock className="mb-2 h-5 w-5 text-amber-600 dark:text-amber-400" />
        <p className="text-sm font-semibold">Admin Only</p>
        <p className="mt-1 text-xs">
          Audit logs are restricted to School Admin accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3.5 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Pinned Zone */}
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] pb-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-2xl">
            Audit Logs
          </h1>
          <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA] sm:text-sm">
            Complete immutable trail of fee collections, TCs, attendance, marks,
            and settings updates.
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs shadow-[var(--shadow-card)]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search actor, details..."
              className="w-56 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] py-1.5 pl-8 pr-3 text-[#171717] placeholder-[#737373] focus:border-[#171717] focus:bg-[var(--surface)] focus:outline-none dark:text-[#F5F5F5]"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 font-semibold text-[#171717] dark:text-[#F5F5F5]"
          >
            <option value="all">All Actions</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[#171717] dark:text-[#F5F5F5]"
          />
          <span className="text-[#737373]">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[#171717] dark:text-[#F5F5F5]"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/25 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Scrollable Data Container */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        {/* Sticky Table Header */}
        <div className="hidden shrink-0 grid-cols-12 border-b border-[var(--border)] bg-[#FAFAFA] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA] lg:grid">
          <span className="col-span-3">Action &amp; Entity</span>
          <span className="col-span-5">Event Summary</span>
          <span className="col-span-2">Actor</span>
          <span className="col-span-2 text-right">Timestamp (IST)</span>
        </div>

        <div className="sidebar-scroll h-full flex-1 overflow-auto">
          {isLoading ? (
            <div className="divide-y divide-[var(--border)]" aria-busy="true">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="grid grid-cols-12 items-center gap-3 px-4 py-3.5"
                >
                  <div className="col-span-6 lg:col-span-3">
                    <SkeletonBar className="h-5 w-32 rounded-md" />
                  </div>
                  <div className="hidden lg:col-span-5 lg:block">
                    <SkeletonBar className="h-3.5 w-64" />
                  </div>
                  <div className="col-span-3 lg:col-span-2">
                    <SkeletonBar className="h-3.5 w-24" />
                  </div>
                  <div className="col-span-3 lg:col-span-2">
                    <SkeletonBar className="ml-auto h-3.5 w-28" />
                  </div>
                </div>
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <ScrollText className="h-8 w-8 stroke-[1.5] text-[#D4D4D8] dark:text-[#3F3F46]" />
              <p className="mt-2 text-sm font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                No matching audit logs found
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {logs.map((log) => {
                const open = expandedId === log.id;
                const summary = summarizeLogEvent(log);
                return (
                  <div key={log.id} className="hover:bg-[var(--surface-muted)]">
                    <button
                      type="button"
                      onClick={() => setExpandedId(open ? null : log.id)}
                      className="grid w-full grid-cols-1 items-center gap-2 px-4 py-3 text-left text-xs lg:grid-cols-12 lg:gap-3"
                    >
                      <div className="flex min-w-0 items-center gap-2 lg:col-span-3">
                        {open ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#737373]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#737373]" />
                        )}
                        <span
                          title={log.action}
                          className="truncate rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#171717] dark:text-[#E5E5E5]"
                        >
                          {log.action}
                        </span>
                      </div>

                      <div className="min-w-0 pl-5 lg:col-span-5 lg:pl-0">
                        <p
                          title={summary}
                          className="truncate font-medium text-[#171717] dark:text-[#F5F5F5]"
                        >
                          {summary}
                        </p>
                        {log.entity_type && (
                          <span className="font-mono text-[10px] text-[#737373] dark:text-[#71717A]">
                            Entity: {log.entity_type}
                          </span>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 pl-5 lg:col-span-2 lg:pl-0">
                        <span className="truncate font-medium text-[#52525B] dark:text-[#D4D4D8]">
                          {log.actor_name}
                        </span>
                        {log.actor_role && (
                          <span className="shrink-0 rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[9px] uppercase text-[#737373] dark:text-[#A1A1AA]">
                            {log.actor_role.replace("_", " ")}
                          </span>
                        )}
                      </div>

                      <div className="whitespace-nowrap pl-5 tabular-nums text-[#737373] dark:text-[#A1A1AA] lg:col-span-2 lg:pl-0 lg:text-right">
                        {formatIstTimestamp(log.created_at)} IST
                      </div>
                    </button>
                    {open && (
                      <div className="border-t border-[var(--border)] bg-[#0A0A0A] px-6 py-3">
                        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                          Raw Event Payload
                        </p>
                        <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-300">
                          {JSON.stringify(log.details, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {total > 50 && (
          <div className="flex shrink-0 items-center justify-between border-t border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5 text-xs">
            <span className="tabular-nums text-[#52525B] dark:text-[#A1A1AA]">
              Page {page} · {total} total events
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold text-[#171717] disabled:opacity-40 dark:text-[#F5F5F5]"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page * 50 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold text-[#171717] disabled:opacity-40 dark:text-[#F5F5F5]"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
