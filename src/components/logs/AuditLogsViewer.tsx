"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Loader2,
  Lock,
  ScrollText,
  Search,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";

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
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <Lock className="mb-2 h-5 w-5 text-amber-600" />
        <p className="text-sm font-semibold">Admin Only</p>
        <p className="mt-1 text-xs">
          Audit logs are restricted to School Admin accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Audit Logs
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Complete immutable trail of fee collections, TCs, attendance, marks,
          and settings updates.
        </p>
      </div>

      {/* Filters */}
      <div className="erp-card flex flex-wrap items-center gap-2.5 rounded-2xl p-4 text-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor, details..."
            className="w-52 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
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
          className="rounded-xl border border-slate-200 px-3 py-2"
        />
        <span className="text-slate-400">to</span>
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2"
        />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="erp-card overflow-hidden rounded-2xl">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading audit trail...
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <ScrollText className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No matching audit logs found
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => {
              const open = expandedId === log.id;
              return (
                <div key={log.id} className="hover:bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : log.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {open ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700 ring-1 ring-inset ring-indigo-200">
                        {log.action}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {log.actor_name}
                      </span>
                      {log.actor_role && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
                          {log.actor_role.replace("_", " ")}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 tabular-nums text-slate-500">
                      {log.entity_type && (
                        <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">
                          {log.entity_type}
                        </span>
                      )}
                      <span>{formatIstTimestamp(log.created_at)} IST</span>
                    </div>
                  </button>
                  {open && (
                    <div className="border-t border-slate-100 bg-slate-950 px-6 py-3">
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

        {total > 50 && (
          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs">
            <span className="tabular-nums text-slate-500">
              Page {page} · {total} total events
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page * 50 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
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
