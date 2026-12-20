"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import type { SchoolDirectoryItem } from "@/types/super-admin";
import { copyToClipboard, generateStrongPassword } from "./helpers";

interface ResetPasswordModalProps {
  school: SchoolDirectoryItem | null;
  onClose: () => void;
  onSuccess: (message: string, auditWarning?: string) => void;
}

export function ResetPasswordModal({
  school,
  onClose,
  onSuccess,
}: ResetPasswordModalProps) {
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  useEffect(() => {
    if (!school) return;
    setNewPassword("");
    setShowPassword(true);
    setError(null);
    setResetDone(false);
    setCopied(false);
    setCopyError(null);
  }, [school]);

  useEffect(() => {
    if (!school) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [school, isSubmitting, onClose]);

  if (!school) return null;

  const admin = school.primary_admin;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!school || !admin) return;
    setError(null);

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(
        `/api/super-admin/schools/${school.id}/reset-password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: admin.id,
            newPassword,
          }),
        }
      );

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        auditWarning?: string;
      };

      if (!response.ok) {
        setError(
          payload.error ||
            `Failed to reset password (HTTP ${response.status}).`
        );
        return;
      }

      setResetDone(true);
      onSuccess(
        `Password reset for ${admin.email} (${school.school_code}).`,
        payload.auditWarning
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while resetting password."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyPassword() {
    if (!admin) return;
    setCopyError(null);
    const ok = await copyToClipboard(
      `NeoZyntra Login Password Reset\nSchool: ${school?.name} (${school?.school_code})\nEmail: ${admin.email}\nNew Password: ${newPassword}`
    );
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setCopyError("Could not copy automatically. Please copy the password manually.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-password-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F172A] px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-indigo-300" />
            <div>
              <h2
                id="reset-password-title"
                className="text-base font-semibold tracking-tight"
              >
                Reset Admin Password
              </h2>
              <p className="text-xs text-slate-300">{school.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5">
          {!admin ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p>
                  No primary <code className="font-mono">school_admin</code>{" "}
                  profile is linked to this school yet.
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            </div>
          ) : resetDone ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div className="text-sm">
                  <p className="font-semibold text-emerald-900">
                    Password updated successfully
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-700">
                    Share this new password securely with {admin.full_name} (
                    {admin.email}).
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-xs font-medium text-amber-800">
                  New Password (shown once)
                </p>
                <p className="mt-1 select-all break-all font-mono text-base font-bold text-slate-900">
                  {newPassword}
                </p>
              </div>

              {copyError && (
                <p className="text-xs text-red-600">{copyError}</p>
              )}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copy Details</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <p>{error}</p>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Target Admin Account
                </p>
                <p className="mt-1 font-semibold text-slate-900">
                  {admin.full_name}
                </p>
                <p className="text-xs text-slate-600">{admin.email}</p>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label
                    htmlFor="reset-new-password"
                    className="text-sm font-medium text-slate-700"
                  >
                    New Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPassword(generateStrongPassword(12));
                      setShowPassword(true);
                      setError(null);
                    }}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Generate Strong Password</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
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

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Resetting...</span>
                    </>
                  ) : (
                    <span>Update Password</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
