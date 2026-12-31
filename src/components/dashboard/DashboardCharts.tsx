"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, IndianRupee, TrendingUp } from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  InlineErrorState,
  SkeletonBar,
} from "@/components/ui/AsyncStates";
import { formatINR } from "@/lib/fees/calc";
import type { DashboardAnalyticsResponse } from "@/types/analytics";

interface DashboardChartsProps {
  analytics: DashboardAnalyticsResponse | null;
  attendancePctToday: number | null;
  isLoading: boolean;
  isStatsLoading?: boolean;
  hasStats?: boolean;
  error?: string | null;
  isRetrying?: boolean;
  onRetry?: () => void;
}

function formatCompactRupee(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000)
    return `₹${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  return `₹${val}`;
}

export function DashboardCharts({
  analytics,
  attendancePctToday,
  isLoading,
  isStatsLoading = false,
  hasStats = false,
  error = null,
  isRetrying = false,
  onRetry,
}: DashboardChartsProps) {
  const [mounted, setMounted] = useState(false);
  const { accentHex, resolvedTheme } = useTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const hasAnalytics = Boolean(analytics);
  const feeTrend = analytics?.feeTrend ?? [];
  const hasFeeActivity = feeTrend.some((d) => d.total > 0);
  const trackColor = resolvedTheme === "dark" ? "#262626" : "#E2E8F0";

  const recovery = analytics?.feeRecovery ?? {
    totalBilled: 0,
    totalCollected: 0,
    totalPending: 0,
    recoveryPct: 0,
  };
  const hasRecoveryData = hasAnalytics && recovery.totalBilled > 0;

  const feeDonut = hasRecoveryData
    ? [
        { name: "Collected", value: recovery.totalCollected, color: "#10B981" },
        { name: "Pending", value: recovery.totalPending, color: "#F43F5E" },
      ]
    : [{ name: "No Dues", value: 1, color: trackColor }];

  const hasAttToday = attendancePctToday !== null;
  const attValue = hasAttToday ? Math.min(100, Math.max(0, attendancePctToday)) : 0;
  const attDonut = hasAttToday
    ? [
        { name: "Present", value: attValue, color: accentHex },
        { name: "Absent/Other", value: Math.max(0, 100 - attValue), color: trackColor },
      ]
    : [{ name: "Unmarked", value: 1, color: trackColor }];

  return (
    <section className="grid gap-4 lg:grid-cols-12">
      {/* Left: Fee Collection Trend */}
      <div className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="nz-icon-well flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-200/80 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300">
                <TrendingUp className="h-4 w-4 stroke-[2]" />
              </span>
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                Fee Collection Trend
              </h2>
              <span className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-medium text-[#737373] dark:text-[#A1A1AA]">
                7 Days
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA]">
              Daily completed payments — Cash vs Digital
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: accentHex }}
              />
              Digital
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Cash
            </span>
          </div>
        </div>

        <div className="mt-4 h-[230px] w-full">
          {error && !hasAnalytics ? (
            <div className="flex h-full items-center justify-center">
              <InlineErrorState
                message={error}
                onRetry={() => onRetry?.()}
                retrying={isRetrying}
              />
            </div>
          ) : isLoading || !mounted || (!hasAnalytics && !error) ? (
            <div
              aria-busy="true"
              className="flex h-full flex-col justify-end gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 p-4"
            >
              <div className="flex h-full items-end gap-3">
                {[38, 62, 48, 76, 55, 84, 68].map((h, idx) => (
                  <div
                    key={idx}
                    style={{ height: `${h}%` }}
                    className="flex-1 animate-pulse rounded-t-md bg-slate-200/80 dark:bg-slate-800"
                  />
                ))}
              </div>
              <div className="flex justify-between gap-3">
                {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <SkeletonBar key={i} className="h-2.5 flex-1" />
                ))}
              </div>
            </div>
          ) : !hasFeeActivity ? (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 text-center dark:border-zinc-700 dark:bg-[#1A1A1A]">
              <span className="nz-icon-well flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-100 text-emerald-700 shadow-xs dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300">
                <IndianRupee className="h-5 w-5 stroke-[2]" />
              </span>
              <p className="mt-3 text-sm font-bold text-slate-800 dark:text-white">
                No fee collections in the last 7 days
              </p>
              <Link
                href="/dashboard/fees"
                className="nz-accent-btn mt-3 inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-bold shadow-sm"
              >
                Open Fee Counter <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={feeTrend}
                margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="gradDigitalS5" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={accentHex} stopOpacity={0.32} />
                    <stop offset="95%" stopColor={accentHex} stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradCashS5" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                  dy={6}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactRupee}
                  tick={{ fill: "#64748B", fontSize: 11 }}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof feeTrend)[number];
                    return (
                      <div className="rounded-2xl border border-slate-700 bg-[#0B1120] px-3.5 py-2.5 text-xs text-white shadow-xl">
                        <p className="mb-1 text-[11px] font-bold text-slate-300">
                          {label}
                        </p>
                        <p className="flex justify-between gap-4 tabular-nums">
                          <span className="text-indigo-300">Digital</span>
                          <span className="font-bold">{formatINR(row.digital)}</span>
                        </p>
                        <p className="flex justify-between gap-4 tabular-nums">
                          <span className="text-emerald-300">Cash</span>
                          <span className="font-bold">{formatINR(row.cash)}</span>
                        </p>
                        <p className="mt-1 border-t border-white/10 pt-1 text-[11px] font-extrabold tabular-nums">
                          Total: {formatINR(row.total)}
                        </p>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cash"
                  stackId="1"
                  stroke="#10B981"
                  strokeWidth={2.2}
                  fill="url(#gradCashS5)"
                />
                <Area
                  type="monotone"
                  dataKey="digital"
                  stackId="1"
                  stroke={accentHex}
                  strokeWidth={2.2}
                  fill="url(#gradDigitalS5)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Right: Circular Progress Donut Rings (Fee Recovery + Today's Attendance) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
        {/* Ring 1: Session Fee Recovery */}
        <div className="flex items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
          {isLoading || (!hasAnalytics && !error) ? (
            <>
              <div className="h-24 w-24 shrink-0 animate-pulse rounded-full border-[10px] border-slate-200/80 dark:border-slate-800" />
              <div className="min-w-0 flex-1 space-y-2">
                <SkeletonBar className="h-4 w-28" />
                <SkeletonBar className="h-3.5 w-full" />
                <SkeletonBar className="h-3.5 w-full" />
              </div>
            </>
          ) : error && !hasAnalytics ? (
            <div className="w-full">
              <p className="mb-2 text-sm font-bold text-slate-900">Fee Recovery</p>
              <InlineErrorState
                message={error}
                onRetry={() => onRetry?.()}
                retrying={isRetrying}
                compact
              />
            </div>
          ) : (
            <>
              <div className="relative h-24 w-24 shrink-0">
                {mounted ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={feeDonut}
                        dataKey="value"
                        innerRadius={32}
                        outerRadius={44}
                        strokeWidth={0}
                        startAngle={90}
                        endAngle={-270}
                      >
                        {feeDonut.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                ) : null}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-extrabold tabular-nums text-slate-900">
                    {hasRecoveryData ? `${recovery.recoveryPct}%` : "—"}
                  </span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm font-bold text-slate-900">Fee Recovery</p>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Collected
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {formatINR(recovery.totalCollected)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    Pending
                  </span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    {formatINR(recovery.totalPending)}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Ring 2: Today's Attendance Overview */}
        <div className="flex items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
          {isStatsLoading ? (
            <>
              <div className="h-24 w-24 shrink-0 animate-pulse rounded-full border-[10px] border-slate-200/80 dark:border-slate-800" />
              <div className="min-w-0 flex-1 space-y-2">
                <SkeletonBar className="h-4 w-36" />
                <SkeletonBar className="h-3.5 w-full" />
                <SkeletonBar className="h-3 w-24" />
              </div>
            </>
          ) : (
            <>
              <div className="relative h-24 w-24 shrink-0">
                {mounted ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={attDonut}
                        dataKey="value"
                        innerRadius={32}
                        outerRadius={44}
                        strokeWidth={0}
                        startAngle={90}
                        endAngle={-270}
                      >
                        {attDonut.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                ) : null}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-extrabold tabular-nums text-slate-900">
                    {hasAttToday ? `${attValue}%` : "—"}
                  </span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm font-bold text-slate-900">
                  Today&apos;s Attendance
                </p>
                <p className="text-xs text-slate-500">
                  {!hasStats
                    ? "Attendance data unavailable."
                    : hasAttToday
                      ? `${attValue}% of marked students present today.`
                      : "No classes marked yet today."}
                </p>
                <Link
                  href="/dashboard/attendance"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  Open Attendance <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
