"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_PLAN_CATALOG,
  type PlanCatalogItem,
  type PlatformSettings,
} from "@/types/platform";

interface PlansCatalogTabProps {
  settings: PlatformSettings;
  onSaved: (next: PlatformSettings, msg: string) => void;
  onError: (msg: string) => void;
}

export function PlansCatalogTab({
  settings,
  onSaved,
  onError,
}: PlansCatalogTabProps) {
  const [plans, setPlans] = useState<PlanCatalogItem[]>(
    settings.plan_catalog.length > 0
      ? settings.plan_catalog
      : DEFAULT_PLAN_CATALOG
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPlans(
      settings.plan_catalog.length > 0
        ? settings.plan_catalog
        : DEFAULT_PLAN_CATALOG
    );
  }, [settings.plan_catalog]);

  function updatePlan(index: number, patch: Partial<PlanCatalogItem>) {
    setPlans((prev) =>
      prev.map((p, i) => (i === index ? { ...p, ...patch } : p))
    );
  }

  function updateFeature(planIdx: number, featIdx: number, val: string) {
    setPlans((prev) =>
      prev.map((p, i) =>
        i === planIdx
          ? {
              ...p,
              features: p.features.map((f, j) => (j === featIdx ? val : f)),
            }
          : p
      )
    );
  }

  function addFeature(planIdx: number) {
    setPlans((prev) =>
      prev.map((p, i) =>
        i === planIdx ? { ...p, features: [...p.features, ""] } : p
      )
    );
  }

  function removeFeature(planIdx: number, featIdx: number) {
    setPlans((prev) =>
      prev.map((p, i) =>
        i === planIdx
          ? { ...p, features: p.features.filter((_, j) => j !== featIdx) }
          : p
      )
    );
  }

  async function handleSave() {
    setSaving(true);
    try {
      const cleaned = plans.map((p) => ({
        ...p,
        name: p.name.trim() || p.key,
        badge: p.badge.trim(),
        features: p.features.map((f) => f.trim()).filter(Boolean),
      }));
      const res = await fetch("/api/super-admin/platform-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_catalog: cleaned }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        settings?: PlatformSettings;
        error?: string;
      };
      if (!res.ok || !payload.settings) {
        onError(payload.error || "Failed to save plan catalog.");
        return;
      }
      onSaved(payload.settings, "Plan catalog & limits saved successfully.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Network error saving plans.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Plans &amp; Limits Catalog
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure pricing and default quotas used automatically inside School Onboarding &amp; Renewal modals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlans(DEFAULT_PLAN_CATALOG)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] px-4 py-2 text-xs font-bold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 disabled:opacity-70"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Plan Catalog
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {plans.map((plan, idx) => (
          <div
            key={plan.key}
            className="erp-card flex flex-col gap-4 rounded-2xl p-5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-[#3B5BFD] dark:bg-indigo-500/15 dark:text-indigo-300">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {plan.name || plan.key}
                  </p>
                  <p className="font-mono text-[10px] font-bold uppercase text-slate-400">
                    DB Tier Key: {plan.key}
                  </p>
                </div>
              </div>
              {plan.badge && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-[#3B5BFD] dark:bg-indigo-500/15 dark:text-indigo-300">
                  {plan.badge}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Display Name
                </label>
                <input
                  type="text"
                  value={plan.name}
                  onChange={(e) => updatePlan(idx, { name: e.target.value })}
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Highlight Badge
                </label>
                <input
                  type="text"
                  value={plan.badge}
                  onChange={(e) => updatePlan(idx, { badge: e.target.value })}
                  placeholder="Most Popular"
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Annual Price (₹/yr)
                </label>
                <input
                  type="number"
                  min={0}
                  value={plan.price_yearly}
                  onChange={(e) =>
                    updatePlan(idx, { price_yearly: Number(e.target.value) || 0 })
                  }
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Max Students
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={plan.max_students}
                    onChange={(e) =>
                      updatePlan(idx, {
                        max_students: Number(e.target.value) || 100,
                      })
                    }
                    className="block w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-bold tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Max Staff
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={plan.max_teachers}
                    onChange={(e) =>
                      updatePlan(idx, {
                        max_teachers: Number(e.target.value) || 20,
                      })
                    }
                    className="block w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-bold tabular-nums text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Included Features
                </p>
                <button
                  type="button"
                  onClick={() => addFeature(idx)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#3B5BFD] hover:bg-indigo-50"
                >
                  <Plus className="h-3 w-3" />
                  Add Feature
                </button>
              </div>
              {plan.features.map((feat, fIdx) => (
                <div key={fIdx} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                  <input
                    type="text"
                    value={feat}
                    onChange={(e) => updateFeature(idx, fIdx, e.target.value)}
                    placeholder="Feature description..."
                    className="block flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => removeFeature(idx, fIdx)}
                    aria-label="Remove feature"
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
