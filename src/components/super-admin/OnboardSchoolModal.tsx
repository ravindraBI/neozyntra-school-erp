"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MessageSquareText,
  Sparkles,
  X,
} from "lucide-react";
import {
  DEFAULT_PLAN_CATALOG,
  type PlanCatalogItem,
} from "@/types/platform";
import {
  PLAN_TYPES,
  type OnboardSchoolResponse,
  type PlanType,
  type SchoolDirectoryItem,
} from "@/types/super-admin";
import {
  addDaysIso,
  buildWhatsAppOnboardingMessage,
  copyToClipboard,
  formatShortDate,
  generateStrongPassword,
  PLAN_META,
  sanitizeSchoolCodeInput,
} from "./helpers";

interface OnboardSchoolModalProps {
  open: boolean;
  today: string;
  planCatalog?: PlanCatalogItem[];
  onClose: () => void;
  onSuccess: (school: SchoolDirectoryItem, auditWarning?: string) => void;
}

interface SuccessCredentials {
  loginUrl: string;
  schoolName: string;
  schoolCode: string;
  adminName: string;
  adminEmail: string;
  temporaryPassword: string;
  validUntil: string;
  auditWarning?: string;
}

export function OnboardSchoolModal({
  open,
  today,
  planCatalog,
  onClose,
  onSuccess,
}: OnboardSchoolModalProps) {
  const catalog =
    planCatalog && planCatalog.length > 0 ? planCatalog : DEFAULT_PLAN_CATALOG;
  const [schoolName, setSchoolName] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [planType, setPlanType] = useState<PlanType>("starter");
  const [maxStudents, setMaxStudents] = useState("500");
  const [validUntil, setValidUntil] = useState(() => addDaysIso(today, 30));
  const [sessionName, setSessionName] = useState("2026-2027");
  const [sessionStartDate, setSessionStartDate] = useState("2026-04-01");
  const [sessionEndDate, setSessionEndDate] = useState("2027-03-31");

  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showPassword, setShowPassword] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessCredentials | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const handleResetAndClose = useCallback(() => {
    setSchoolName("");
    setSchoolCode("");
    setPhone("");
    setAddress("");
    setPlanType("starter");
    setMaxStudents("500");
    setValidUntil(addDaysIso(today, 30));
    setSessionName("2026-2027");
    setSessionStartDate("2026-04-01");
    setSessionEndDate("2027-03-31");
    setAdminName("");
    setAdminEmail("");
    setAdminPassword("");
    setShowPassword(true);
    setError(null);
    setSuccess(null);
    setCopied(false);
    setCopyError(null);
    setIsSubmitting(false);
    onClose();
  }, [today, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        handleResetAndClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isSubmitting, handleResetAndClose]);

  if (!open) return null;

  function handlePlanChange(nextPlan: PlanType) {
    setPlanType(nextPlan);
    const matched = catalog.find((item) => item.key === nextPlan);
    setMaxStudents(
      String(matched?.max_students ?? PLAN_META[nextPlan].defaultStudents)
    );
    if (nextPlan === "trial") {
      setValidUntil(addDaysIso(today, 14));
    } else {
      setValidUntil(addDaysIso(today, 365));
    }
  }

  function handleGeneratePassword() {
    setAdminPassword(generateStrongPassword(12));
    setShowPassword(true);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedCode = sanitizeSchoolCodeInput(schoolCode);
    if (trimmedCode.length < 2) {
      setError("School code must be at least 2 alphanumeric characters.");
      return;
    }
    if (adminPassword.length < 8) {
      setError("Admin password must be at least 8 characters long.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/super-admin/schools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName: schoolName.trim(),
          schoolCode: trimmedCode,
          phone: phone.trim(),
          address: address.trim(),
          planType,
          maxStudents: Number(maxStudents),
          validUntil,
          sessionName: sessionName.trim(),
          sessionStartDate,
          sessionEndDate,
          adminName: adminName.trim(),
          adminEmail: adminEmail.trim().toLowerCase(),
          adminPassword,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as Partial<
        OnboardSchoolResponse & { error?: string }
      >;

      if (!response.ok || !payload.school || !payload.credentials) {
        setError(
          payload.error ||
            `Onboarding failed (HTTP ${response.status}). Please try again.`
        );
        return;
      }

      const loginUrl = `${window.location.origin}/login`;
      setSuccess({
        loginUrl,
        schoolName: payload.credentials.schoolName,
        schoolCode: payload.credentials.schoolCode,
        adminName: payload.credentials.adminName,
        adminEmail: payload.credentials.adminEmail,
        temporaryPassword: adminPassword,
        validUntil: payload.credentials.validUntil,
        auditWarning: payload.auditWarning,
      });

      onSuccess(payload.school, payload.auditWarning);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while onboarding school."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyWhatsApp() {
    if (!success) return;
    setCopyError(null);
    const message = buildWhatsAppOnboardingMessage(success);
    const ok = await copyToClipboard(message);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setCopyError(
        "Unable to access clipboard automatically. Please select and copy the details manually."
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboard-school-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F172A] px-6 py-4 text-white">
          <div>
            <h2
              id="onboard-school-title"
              className="text-lg font-semibold tracking-tight"
            >
              {success ? "School Onboarded Successfully" : "Onboard New School"}
            </h2>
            <p className="text-xs text-slate-300">
              {success
                ? "Share these credentials safely with the school administrator."
                : "Atomic setup: Auth user, school, 2026-2027 session, settings, and admin profile."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-5">
          {success ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-sm font-semibold text-emerald-900">
                    {success.schoolName} is live and ready!
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-700">
                    School code{" "}
                    <span className="font-mono font-semibold">
                      {success.schoolCode}
                    </span>{" "}
                    and primary admin account have been provisioned.
                  </p>
                </div>
              </div>

              {success.auditWarning && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>{success.auditWarning}</span>
                </div>
              )}

              {/* WhatsApp Credentials Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <MessageSquareText className="h-4 w-4 text-emerald-600" />
                  <span>Onboarding Credentials Card</span>
                </div>

                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2">
                    <dt className="text-xs font-medium text-slate-500">
                      Login URL
                    </dt>
                    <dd className="mt-0.5 break-all font-mono text-xs font-semibold text-indigo-700">
                      {success.loginUrl}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <dt className="text-xs font-medium text-slate-500">
                      School Name
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {success.schoolName}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <dt className="text-xs font-medium text-slate-500">
                      School Code
                    </dt>
                    <dd className="mt-0.5">
                      <span className="inline-flex rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                        {success.schoolCode}
                      </span>
                    </dd>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <dt className="text-xs font-medium text-slate-500">
                      Admin Email
                    </dt>
                    <dd className="mt-0.5 break-all font-medium text-slate-900">
                      {success.adminEmail}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <dt className="text-xs font-medium text-slate-500">
                      Valid Until
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {formatShortDate(success.validUntil)}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 sm:col-span-2">
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Temporary Password (shown once)</span>
                    </dt>
                    <dd className="mt-1 select-all break-all font-mono text-base font-bold tracking-wide text-slate-900">
                      {success.temporaryPassword}
                    </dd>
                  </div>
                </dl>

                {copyError && (
                  <p className="mt-3 text-xs text-red-600">{copyError}</p>
                )}

                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleCopyWhatsApp}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2"
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Copied for WhatsApp!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>Copy for WhatsApp</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleResetAndClose}
                    className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form
              id="onboard-school-form"
              onSubmit={handleSubmit}
              className="space-y-6"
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

              {/* Section 1: School & Plan Details */}
              <fieldset className="space-y-4">
                <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  1. School &amp; Plan Details
                </legend>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="onboard-school-name"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      School Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="onboard-school-name"
                      type="text"
                      required
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Delhi Public School, Jaipur"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-school-code"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      School Code <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="onboard-school-code"
                      type="text"
                      required
                      value={schoolCode}
                      onChange={(e) =>
                        setSchoolCode(sanitizeSchoolCodeInput(e.target.value))
                      }
                      disabled={isSubmitting}
                      placeholder="DPSJPR01"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Uppercase letters &amp; numbers only.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-phone"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Phone Number
                    </label>
                    <input
                      id="onboard-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="+91 98765 43210"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="onboard-address"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Address
                    </label>
                    <input
                      id="onboard-address"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Sector 12, Vaishali Nagar, Jaipur, Rajasthan"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-plan"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Plan Type <span className="text-red-500">*</span>
                    </label>
                    <select
                      id="onboard-plan"
                      value={planType}
                      onChange={(e) =>
                        handlePlanChange(e.target.value as PlanType)
                      }
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    >
                      {PLAN_TYPES.map((plan) => {
                        const cat = catalog.find((c) => c.key === plan);
                        return (
                          <option key={plan} value={plan}>
                            {cat ? `${cat.name} (₹${cat.price_yearly.toLocaleString("en-IN")}/yr · ${cat.max_students} max)` : PLAN_META[plan].label}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-max-students"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Max Students <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="onboard-max-students"
                      type="number"
                      min={1}
                      max={100000}
                      required
                      value={maxStudents}
                      onChange={(e) => setMaxStudents(e.target.value)}
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="onboard-valid-until"
                        className="text-sm font-medium text-slate-700"
                      >
                        Valid Until <span className="text-red-500">*</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        {[
                          { label: "+14d", days: 14 },
                          { label: "+30d", days: 30 },
                          { label: "+1yr", days: 365 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              setValidUntil(addDaysIso(today, preset.days))
                            }
                            disabled={isSubmitting}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      id="onboard-valid-until"
                      type="date"
                      required
                      value={validUntil}
                      onChange={(e) => setValidUntil(e.target.value)}
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-session-name"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Academic Session <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="onboard-session-name"
                      type="text"
                      required
                      value={sessionName}
                      onChange={(e) => setSessionName(e.target.value)}
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="onboard-session-start"
                        className="mb-1 block text-sm font-medium text-slate-700"
                      >
                        Start Date
                      </label>
                      <input
                        id="onboard-session-start"
                        type="date"
                        required
                        value={sessionStartDate}
                        onChange={(e) => setSessionStartDate(e.target.value)}
                        disabled={isSubmitting}
                        className="block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="onboard-session-end"
                        className="mb-1 block text-sm font-medium text-slate-700"
                      >
                        End Date
                      </label>
                      <input
                        id="onboard-session-end"
                        type="date"
                        required
                        value={sessionEndDate}
                        onChange={(e) => setSessionEndDate(e.target.value)}
                        disabled={isSubmitting}
                        className="block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                </div>
              </fieldset>

              <hr className="border-slate-200" />

              {/* Section 2: Primary Admin Credentials */}
              <fieldset className="space-y-4">
                <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  2. Primary School Admin Credentials
                </legend>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="onboard-admin-name"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Admin Full Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="onboard-admin-name"
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Rajesh Sharma"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-admin-email"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Admin Email <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="onboard-admin-email"
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="principal@dpsjaipur.edu.in"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="onboard-admin-password"
                        className="text-sm font-medium text-slate-700"
                      >
                        Temporary Password <span className="text-red-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleGeneratePassword}
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Generate Strong Password</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="onboard-admin-password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        disabled={isSubmitting}
                        placeholder="Minimum 8 characters"
                        className="block w-full rounded-lg border border-slate-300 py-2 pl-3 pr-10 font-mono text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:bg-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </fieldset>
            </form>
          )}
        </div>

        {/* Footer for Form View */}
        {!success && (
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
            <button
              type="button"
              onClick={handleResetAndClose}
              disabled={isSubmitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="onboard-school-form"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Onboarding...</span>
                </>
              ) : (
                <span>Onboard School</span>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
