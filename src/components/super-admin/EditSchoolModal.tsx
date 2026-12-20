"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
import {
  PLAN_TYPES,
  SCHOOL_SUBSCRIPTION_STATUSES,
  type PlanType,
  type SchoolDirectoryItem,
  type SchoolSubscriptionStatus,
} from "@/types/super-admin";
import { addDaysIso, PLAN_META, STATUS_META } from "./helpers";

interface EditSchoolModalProps {
  school: SchoolDirectoryItem | null;
  today: string;
  onClose: () => void;
  onSaved: (message: string, auditWarning?: string) => Promise<void> | void;
}

export function EditSchoolModal({
  school,
  today,
  onClose,
  onSaved,
}: EditSchoolModalProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [planType, setPlanType] = useState<PlanType>("starter");
  const [maxStudents, setMaxStudents] = useState("500");
  const [validUntil, setValidUntil] = useState("");
  const [subscriptionStatus, setSubscriptionStatus] =
    useState<SchoolSubscriptionStatus>("active");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!school) return;
    setName(school.name);
    setPhone(school.phone ?? "");
    setAddress(school.address ?? "");
    setPlanType(
      (PLAN_TYPES.includes(school.plan_type as PlanType)
        ? school.plan_type
        : "starter") as PlanType
    );
    setMaxStudents(String(school.max_students));
    setValidUntil(school.valid_until);
    setSubscriptionStatus(
      (SCHOOL_SUBSCRIPTION_STATUSES.includes(
        school.subscription_status as SchoolSubscriptionStatus
      )
        ? school.subscription_status
        : school.effective_status) as SchoolSubscriptionStatus
    );
    setError(null);
  }, [school]);

  useEffect(() => {
    if (!school) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [school, isSaving, onClose]);

  if (!school) return null;

  function extendFromCurrentOrToday(days: number) {
    const base = validUntil && validUntil >= today ? validUntil : today;
    setValidUntil(addDaysIso(base, days));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!school) return;
    setError(null);
    setIsSaving(true);

    try {
      const response = await fetch(`/api/super-admin/schools/${school.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
          address: address.trim() || null,
          plan_type: planType,
          max_students: Number(maxStudents),
          valid_until: validUntil,
          subscription_status: subscriptionStatus,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        auditWarning?: string;
      };

      if (!response.ok) {
        setError(
          payload.error ||
            `Failed to update school (HTTP ${response.status}).`
        );
        return;
      }

      await onSaved(
        `Updated plan & settings for ${name.trim() || school.name}.`,
        payload.auditWarning
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error while saving."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-school-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F172A] px-6 py-4 text-white">
          <div>
            <h2
              id="edit-school-title"
              className="text-lg font-semibold tracking-tight"
            >
              Edit Plan &amp; Extend Validity
            </h2>
            <p className="text-xs text-slate-300">
              {school.name}{" "}
              <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                {school.school_code}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          id="edit-school-form"
          onSubmit={handleSubmit}
          className="space-y-4 overflow-y-auto px-6 py-5"
        >
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p>{error}</p>
            </div>
          )}

          <div>
            <label
              htmlFor="edit-name"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              School Name
            </label>
            <input
              id="edit-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isSaving}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-plan"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Plan Type
              </label>
              <select
                id="edit-plan"
                value={planType}
                onChange={(e) => setPlanType(e.target.value as PlanType)}
                disabled={isSaving}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
              >
                {PLAN_TYPES.map((plan) => (
                  <option key={plan} value={plan}>
                    {PLAN_META[plan].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-status"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Subscription Status
              </label>
              <select
                id="edit-status"
                value={subscriptionStatus}
                onChange={(e) =>
                  setSubscriptionStatus(
                    e.target.value as SchoolSubscriptionStatus
                  )
                }
                disabled={isSaving}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
              >
                {SCHOOL_SUBSCRIPTION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_META[status].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-max-students"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Max Students
              </label>
              <input
                id="edit-max-students"
                type="number"
                min={1}
                max={100000}
                required
                value={maxStudents}
                onChange={(e) => setMaxStudents(e.target.value)}
                disabled={isSaving}
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="edit-phone"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Phone
              </label>
              <input
                id="edit-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={isSaving}
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="edit-valid-until"
                className="text-sm font-medium text-slate-700"
              >
                Valid Until
              </label>
              <div className="flex items-center gap-1.5">
                {[
                  { label: "+30d", days: 30 },
                  { label: "+90d", days: 90 },
                  { label: "+1yr", days: 365 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => extendFromCurrentOrToday(preset.days)}
                    disabled={isSaving}
                    className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-100"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              id="edit-valid-until"
              type="date"
              required
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              disabled={isSaving}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="edit-address"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Address
            </label>
            <input
              id="edit-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              disabled={isSaving}
              className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
            />
          </div>
        </form>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-school-form"
            disabled={isSaving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-70"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <span>Save Changes</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
