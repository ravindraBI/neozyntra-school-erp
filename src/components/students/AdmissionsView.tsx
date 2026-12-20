"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  Users,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import type { ClassDirectoryItem } from "@/types/academics";
import {
  STUDENT_CATEGORIES,
  STUDENT_GENDERS,
  type FamilyRecord,
  type StudentSiblingSummary,
} from "@/types/students";

interface AdmissionSuccessState {
  admissionNo: string;
  studentName: string;
  classLabel: string;
  sessionName: string;
  familyCode: string;
  familyCreated: boolean;
  auditWarning?: string;
}

function normalizeTenDigit(raw: string): string {
  let d = raw.replace(/[^\d]/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

export function AdmissionsView() {
  const { activeSessionId, activeSession, profile } = useSchoolContext();
  const isSchoolAdmin = profile.role === "school_admin";

  const [classes, setClasses] = useState<ClassDirectoryItem[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState(true);

  // Form state
  const [classId, setClassId] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [admissionNo, setAdmissionNo] = useState("");
  const [admissionDate, setAdmissionDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState("Male");
  const [dob, setDob] = useState("");
  const [category, setCategory] = useState("General");
  const [aadhaarNo, setAadhaarNo] = useState("");
  const [samagraId, setSamagraId] = useState("");

  const [phone, setPhone] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [motherName, setMotherName] = useState("");
  const [address, setAddress] = useState("");

  // Live sibling lookup state
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [matchedFamily, setMatchedFamily] = useState<FamilyRecord | null>(null);
  const [matchedSiblings, setMatchedSiblings] = useState<
    StudentSiblingSummary[]
  >([]);
  const [unlinkFamily, setUnlinkFamily] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<AdmissionSuccessState | null>(null);

  const loadClasses = useCallback(async () => {
    setIsLoadingClasses(true);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/classes${qs}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        classes?: ClassDirectoryItem[];
      };
      const active = (data.classes ?? []).filter((c) => c.is_active);
      setClasses(active);
      setClassId((prev) =>
        prev && active.some((c) => c.id === prev) ? prev : active[0]?.id ?? ""
      );
    } finally {
      setIsLoadingClasses(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  // Live 10-digit Indian phone lookup for auto family/sibling linking.
  useEffect(() => {
    const cleaned = normalizeTenDigit(phone);
    if (!/^[6-9]\d{9}$/.test(cleaned)) {
      setMatchedFamily(null);
      setMatchedSiblings([]);
      setUnlinkFamily(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsLookingUp(true);
      try {
        const qs = activeSessionId
          ? `&sessionId=${encodeURIComponent(activeSessionId)}`
          : "";
        const res = await fetch(
          `/api/school/families/lookup?phone=${encodeURIComponent(cleaned)}${qs}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          found: boolean;
          family: FamilyRecord | null;
          siblings: StudentSiblingSummary[];
        };
        if (cancelled) return;
        if (data.found && data.family) {
          setMatchedFamily(data.family);
          setMatchedSiblings(data.siblings ?? []);
          setUnlinkFamily(false);
          // Auto-prefill parent details cleanly.
          setFatherName(data.family.father_name);
          if (data.family.mother_name) setMotherName(data.family.mother_name);
          if (data.family.alt_phone) setAltPhone(data.family.alt_phone);
          if (data.family.address) setAddress(data.family.address);
        } else {
          setMatchedFamily(null);
          setMatchedSiblings([]);
          setUnlinkFamily(false);
        }
      } finally {
        if (!cancelled) setIsLookingUp(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [phone, activeSessionId]);

  function handleResetForm() {
    setRollNo("");
    setAdmissionNo("");
    setFullName("");
    setGender("Male");
    setDob("");
    setCategory("General");
    setAadhaarNo("");
    setSamagraId("");
    setPhone("");
    setAltPhone("");
    setFatherName("");
    setMotherName("");
    setAddress("");
    setMatchedFamily(null);
    setMatchedSiblings([]);
    setUnlinkFamily(false);
    setError(null);
    setSuccess(null);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/school/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          class_id: classId,
          roll_no: rollNo.trim() || undefined,
          admission_no: admissionNo.trim().toUpperCase() || undefined,
          admission_date: admissionDate,
          full_name: fullName.trim(),
          gender,
          dob: dob || undefined,
          category,
          aadhaar_no: aadhaarNo.trim() || undefined,
          samagra_id: samagraId.trim() || undefined,
          phone: phone.trim(),
          alt_phone: altPhone.trim() || undefined,
          father_name: fatherName.trim(),
          mother_name: motherName.trim() || undefined,
          address: address.trim() || undefined,
          family_id:
            matchedFamily && !unlinkFamily ? matchedFamily.id : undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        student?: { admission_no: string; full_name: string };
        family?: { family_code: string };
        familyCreated?: boolean;
        className?: string;
        classSection?: string;
        sessionName?: string;
        auditWarning?: string;
      };

      if (!res.ok || !data.student) {
        setError(data.error || `Admission failed (HTTP ${res.status}).`);
        return;
      }

      setSuccess({
        admissionNo: data.student.admission_no,
        studentName: data.student.full_name,
        classLabel: `${data.className ?? ""} - ${data.classSection ?? ""}`,
        sessionName: data.sessionName ?? activeSession?.name ?? "",
        familyCode: data.family?.family_code ?? "",
        familyCreated: Boolean(data.familyCreated),
        auditWarning: data.auditWarning,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error submitting admission."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            New Student Admission
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Fast 3-step admission with live phone-based sibling lookup and
            automatic family linking.
          </p>
        </div>

        <Link
          href="/dashboard/students"
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Users className="h-4 w-4 text-slate-500" />
          <span>Students Directory</span>
        </Link>
      </div>

      {!isSchoolAdmin ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="h-4 w-4 shrink-0 text-amber-600" />
          <span>Only School Admin accounts can admit new students.</span>
        </div>
      ) : success ? (
        <section className="space-y-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Student Admitted Successfully!
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                <strong className="text-slate-900">{success.studentName}</strong>{" "}
                has been enrolled in{" "}
                <strong className="text-slate-900">{success.classLabel}</strong>{" "}
                ({success.sessionName}).
              </p>
            </div>
          </div>

          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <dt className="text-xs font-medium text-slate-500">
                Admission No
              </dt>
              <dd className="mt-1 font-mono text-sm font-bold text-slate-900">
                {success.admissionNo}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <dt className="text-xs font-medium text-slate-500">Class</dt>
              <dd className="mt-1 text-sm font-bold text-slate-900">
                {success.classLabel}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <dt className="text-xs font-medium text-slate-500">
                Family Code
              </dt>
              <dd className="mt-1 text-sm font-bold text-indigo-700">
                {success.familyCode}{" "}
                <span className="text-[11px] font-normal text-slate-500">
                  ({success.familyCreated ? "New" : "Linked"})
                </span>
              </dd>
            </div>
          </dl>

          {success.auditWarning && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {success.auditWarning}
            </p>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={handleResetForm}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Admit Another Student</span>
            </button>
            <Link
              href="/dashboard/students"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Users className="h-4 w-4 text-slate-500" />
              <span>View Students Directory</span>
            </Link>
          </div>
        </section>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p>{error}</p>
            </div>
          )}

          {/* Section 1: Academic Placement */}
          <fieldset className="space-y-4">
            <legend className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>1. Academic Placement</span>
            </legend>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Academic Session
                </label>
                <div className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-800">
                  {activeSession?.name ?? "No session"}
                </div>
              </div>

              <div>
                <label
                  htmlFor="adm-class"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Class &amp; Section *
                </label>
                <select
                  id="adm-class"
                  required
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  disabled={isLoadingClasses || isSubmitting}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                >
                  {classes.length === 0 ? (
                    <option value="">No active classes</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="adm-roll"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Roll No
                </label>
                <input
                  id="adm-roll"
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Optional"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label
                  htmlFor="adm-no"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Admission No
                </label>
                <input
                  id="adm-no"
                  value={admissionNo}
                  onChange={(e) => setAdmissionNo(e.target.value.toUpperCase())}
                  disabled={isSubmitting}
                  placeholder="Auto (ADM-2026-0001)"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
            </div>
          </fieldset>

          <hr className="border-slate-200" />

          {/* Section 2: Student Details */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              2. Student Details
            </legend>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="adm-name"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Student Full Name *
                </label>
                <input
                  id="adm-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Aarav Sharma"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label
                  htmlFor="adm-date"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Admission Date *
                </label>
                <input
                  id="adm-date"
                  type="date"
                  required
                  value={admissionDate}
                  onChange={(e) => setAdmissionDate(e.target.value)}
                  disabled={isSubmitting}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label
                  htmlFor="adm-gender"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Gender
                </label>
                <select
                  id="adm-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  disabled={isSubmitting}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                >
                  {STUDENT_GENDERS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="adm-dob"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Date of Birth
                </label>
                <input
                  id="adm-dob"
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  disabled={isSubmitting}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label
                  htmlFor="adm-category"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Category
                </label>
                <select
                  id="adm-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={isSubmitting}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                >
                  {STUDENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="adm-aadhaar"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Aadhaar No (12 digits)
                </label>
                <input
                  id="adm-aadhaar"
                  value={aadhaarNo}
                  onChange={(e) => setAadhaarNo(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Optional"
                  maxLength={14}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="adm-samagra"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Samagra ID / State ID
                </label>
                <input
                  id="adm-samagra"
                  value={samagraId}
                  onChange={(e) => setSamagraId(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Optional"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
            </div>
          </fieldset>

          <hr className="border-slate-200" />

          {/* Section 3: Parent & Family Details (with Live Sibling Lookup) */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              3. Parent &amp; Family Details
            </legend>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="adm-phone"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Primary Mobile Number (10-digit) *
                </label>
                <div className="relative">
                  <input
                    id="adm-phone"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={isSubmitting}
                    placeholder="9811223344"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                  {isLookingUp && (
                    <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-indigo-500" />
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Existing siblings are detected automatically on 10-digit entry.
                </p>
              </div>

              <div>
                <label
                  htmlFor="adm-alt-phone"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Alternate Mobile Number
                </label>
                <input
                  id="adm-alt-phone"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Optional"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
            </div>

            {matchedFamily && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 font-semibold">
                    <Users className="h-4 w-4 text-indigo-600" />
                    <span>
                      Existing Family Found ({matchedFamily.family_code})
                    </span>
                  </p>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-indigo-800">
                    <input
                      type="checkbox"
                      checked={!unlinkFamily}
                      onChange={(e) => setUnlinkFamily(!e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-indigo-300 text-indigo-600"
                    />
                    <span>Link as sibling</span>
                  </label>
                </div>
                {matchedSiblings.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2 text-xs">
                    {matchedSiblings.map((sib) => (
                      <li
                        key={sib.id}
                        className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-slate-800"
                      >
                        <span className="font-semibold">{sib.full_name}</span>
                        {sib.class_name
                          ? ` (${sib.class_name}-${sib.class_section})`
                          : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="adm-father"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Father&apos;s Name *
                </label>
                <input
                  id="adm-father"
                  required
                  value={fatherName}
                  onChange={(e) => setFatherName(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Rajesh Sharma"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div>
                <label
                  htmlFor="adm-mother"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Mother&apos;s Name
                </label>
                <input
                  id="adm-mother"
                  value={motherName}
                  onChange={(e) => setMotherName(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Sunita Sharma"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="adm-address"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Residential Address
                </label>
                <input
                  id="adm-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={isSubmitting}
                  placeholder="Street, Area, City, State - PIN"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
            </div>
          </fieldset>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={handleResetForm}
              disabled={isSubmitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear Form
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !classId || !activeSessionId}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-6 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Admitting...</span>
                </>
              ) : (
                <span>Complete Admission</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
