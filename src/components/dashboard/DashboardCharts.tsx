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
import { ArrowRight, IndianRupee, Loader2, TrendingUp } from "lucide-react";
import { formatINR } from "@/lib/fees/calc";
import type { DashboardAnalyticsResponse } from "@/types/analytics";

interface DashboardChartsProps {
  analytics: DashboardAnalyticsResponse | null;
  isLoading: boolean;
}

function formatCompactRupee(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  return `₹${val}`;
}

export function DashboardCharts({ analytics, isLoading }: DashboardChartsProps) {
  const [mounted, setMounted] = useState(false);

  // Guard Recharts ResponsiveContainer against SSR/hydration dimension warnings
  useEffect(() => {
    setMounted(true);
  }, []);

  const feeTrend = analytics?.feeTrend ?? [];
  const hasFeeActivity = feeTrend.some((d) => d.total > 0);

  const recovery = analytics?.feeRecovery ?? {
    totalBilled: 0,
    totalCollected: 0,
    totalPending: 0,
    recoveryPct: 0,
  };
  const hasRecoveryData = recovery.totalBilled > 0;

  const donutData = hasRecoveryData
    ? [
        { name: "Collected", value: recovery.totalCollected, color: "#10B981" },
        { name: "Pending", value: recovery.totalPending, color: "#F43F5E" },
      ]
    : [{ name: "No Dues", value: 1, color: "#E2E8F0" }];

  const attendanceTrend = analytics?.attendanceTrend ?? [];

  return (
    <section className="grid gap-4 lg:grid-cols-12">
      {/* Left (2/3): Fee Collection Trend */}
      <div className="erp-card flex flex-col rounded-2xl p-5 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Fee Collection Trend
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                Last 7 Days
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Daily completed payments split by Cash vs Digital (UPI / Bank /
              Online)
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              Digital
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Cash
            </span>
          </div>
        </div>

        <div className="mt-4 h-[230px] w-full">
          {isLoading || !mounted ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading fee trend...
            </div>
          ) : !hasFeeActivity ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200">
                <IndianRupee className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                No fee collections recorded in the last 7 days
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Once payments are collected, daily Cash vs Digital trends will
                appear here automatically.
              </p>
              <Link
                href="/dashboard/fees"
                className="mt-3 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
              >
                <span>Open Fee Counter</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={feeTrend}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="gradDigital" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradCash" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E2E8F0"
                />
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
                      <div className="rounded-xl border border-slate-700 bg-[#0B1120] px-3 py-2.5 text-xs text-white shadow-xl">
                        <p className="mb-1.5 font-semibold text-slate-300">
                          {label}
                        </p>
                        <div className="space-y-1 tabular-nums">
                          <p className="flex items-center justify-between gap-5">
                            <span className="inline-flex items-center gap-1.5 text-indigo-300">
                              <span className="h-2 w-2 rounded-full bg-indigo-400" />
                              Digital
                            </span>
                            <span className="font-semibold">
                              {formatINR(row.digital)}
                            </span>
                          </p>
                          <p className="flex items-center justify-between gap-5">
                            <span className="inline-flex items-center gap-1.5 text-emerald-300">
                              <span className="h-2 w-2 rounded-full bg-emerald-400" />
                              Cash
                            </span>
                            <span className="font-semibold">
                              {formatINR(row.cash)}
                            </span>
                          </p>
                          <div className="border-t border-white/10 pt-1 text-[11px] font-bold text-white">
                            Total: {formatINR(row.total)}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cash"
                  stackId="1"
                  stroke="#10B981"
                  strokeWidth={2}
                  fill="url(#gradCash)"
                />
                <Area
                  type="monotone"
                  dataKey="digital"
                  stackId="1"
                  stroke="#4F46E5"
                  strokeWidth={2}
                  fill="url(#gradDigital)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Right (1/3): Fee Recovery Donut + 7-Day Attendance Strip */}
      <div className="erp-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Session Fee Recovery
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Collected vs pending across generated dues
          </p>
        </div>

        <div className="relative my-2 h-[145px] w-full">
          {isLoading || !mounted ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={62}
                    strokeWidth={hasRecoveryData ? 2 : 0}
                    stroke="#FFFFFF"
                    paddingAngle={hasRecoveryData ? 2 : 0}
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  {hasRecoveryData && (
                    <Tooltip
                      formatter={(value) => formatINR(Number(value ?? 0))}
                      contentStyle={{
                        backgroundColor: "#0B1120",
                        border: "1px solid #334155",
                        borderRadius: "10px",
                        fontSize: "12px",
                        color: "#FFFFFF",
                      }}
                      itemStyle={{ color: "#E2E8F0" }}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-2xl font-extrabold tabular-nums text-slate-900">
                  {hasRecoveryData ? `${recovery.recoveryPct}%` : "—"}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Recovered
                </span>
              </div>
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
          <div className="rounded-xl bg-emerald-50/80 px-3 py-2 ring-1 ring-inset ring-emerald-200/70">
            <p className="text-[10px] font-semibold uppercase text-emerald-700">
              Collected
            </p>
            <p className="font-bold text-emerald-900">
              {formatINR(recovery.totalCollected)}
            </p>
          </div>
          <div className="rounded-xl bg-rose-50/80 px-3 py-2 ring-1 ring-inset ring-rose-200/70">
            <p className="text-[10px] font-semibold uppercase text-rose-700">
              Pending
            </p>
            <p className="font-bold text-rose-900">
              {formatINR(recovery.totalPending)}
            </p>
          </div>
        </div>

        {/* Compact 7-day Attendance mini bars */}
        {attendanceTrend.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Attendance (7 Days)</span>
              <Link
                href="/dashboard/attendance?tab=register"
                className="text-indigo-600 hover:underline"
              >
                Register →
              </Link>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {attendanceTrend.map((d) => (
                <div
                  key={d.date}
                  title={`${d.label}: ${d.pct !== null ? `${d.pct}% (${d.present}/${d.marked})` : "Not marked"}`}
                  className="flex flex-col items-center gap-1"
                >
                  <div className="flex h-7 w-full items-end overflow-hidden rounded bg-slate-100">
                    <div
                      className={`w-full rounded transition-all ${
                        d.pct === null
                          ? "bg-transparent"
                          : d.pct >= 85
                            ? "bg-emerald-500"
                            : d.pct >= 75
                              ? "bg-amber-400"
                              : "bg-rose-500"
                      }`}
                      style={{ height: d.pct !== null ? `${Math.max(12, d.pct)}%` : "0%" }}
                    />
                  </div>
                  <span className="text-[9px] font-medium tabular-nums text-slate-400">
                    {d.date.slice(8, 10)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
