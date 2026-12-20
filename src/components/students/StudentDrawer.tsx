"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Save,
  Users,
  X,
} from "lucide-react";
import {
  STUDENT_CATEGORIES,
  STUDENT_GENDERS,
  STUDENT_STATUSES,
  type StudentDetailResponse,
} from "@/types/students";

interface StudentDrawerProps {
  studentId: string | null;
  activeSessionId: string | null;
  classes: { id: string; name: string; section: string }[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

export function StudentDrawer({
  studentId,
  activeSessionId,
  classes,
  canEdit,
  onClose,
  onSaved,
}: StudentDrawerProps) {
  const [detail, setDetail] = useState<StudentDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState("");
  const [category, setCategory] = useState("General");
  const [fatherName, setFatherName] = useState("");
  const [motherName, setMotherName] = useState("");
  const [phone, setPhone] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [aadhaarNo, setAadhaarNo] = useState("");
  const [samagraId, setSamagraId] = useState("");
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState("active");
  const [classId, setClassId] = useState("");
  const [rollNo, setRollNo] = useState("");

  const loadDetail = useCallback(async () => {
    if (!studentId) return;
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/students/${studentId}${qs}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as Partial<
        StudentDetailResponse & { error?: string }
      >;
      if (!res.ok || !data.student) {
        setError(
          data.error || `Failed to load student profile (HTTP ${res.status}).`
        );
        return;
      }
      setDetail(data as StudentDetailResponse);
      setFullName(data.student.full_name);
      setGender(data.student.gender ?? "");
      setDob(data.student.dob ?? "");
      setCategory(data.student.category ?? "General");
      setFatherName(data.student.father_name);
      setMotherName(data.student.mother_name ?? "");
      setPhone(data.student.phone);
      setAltPhone(data.student.alt_phone ?? "");
      setAadhaarNo(data.student.aadhaar_no ?? "");
      setSamagraId(data.student.samagra_id ?? "");
      setAddress(data.student.address ?? "");
      setStatus(data.student.status);
      setClassId(data.enrollment?.class_id ?? "");
      setRollNo(data.enrollment?.roll_no ?? "");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading profile."
      );
    } finally {
      setIsLoading(false);
    }
  }, [studentId, activeSessionId]);

  useEffect(() => {
    if (!studentId) return;
    void loadDetail();
  }, [studentId, loadDetail]);

  useEffect(() => {
    if (!studentId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [studentId, isSaving, onClose]);

  if (!studentId) return null;

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!studentId) return;
    setError(null);
    setIsSaving(true);
    try {
      const res = await fetch(`/api/school/students/${studentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          gender: gender || null,
          dob: dob || null,
          category,
          father_name: fatherName.trim(),
          mother_name: motherName.trim() || null,
          phone: phone.trim(),
          alt_phone: altPhone.trim() || null,
          aadhaar_no: aadhaarNo.trim() || null,
          samagra_id: samagraId.trim() || null,
          address: address.trim() || null,
          status,
          academic_session_id: activeSessionId ?? undefined,
          class_id: classId || undefined,
          roll_no: rollNo.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || `Failed to save changes (HTTP ${res.status}).`);
        return;
      }
      await onSaved(`Updated profile for ${fullName.trim()}.`);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error saving student."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between bg-[#0F172A] px-6 py-4 text-white">
          <div>
            <h2 className="text-base font-semibold">
              {detail?.student.full_name ?? "Student Profile"}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-300">
              {detail?.student.admission_no ?? ""}
              {detail?.family ? ` · ${detail.family.family_code}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close drawer"
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Loading student profile...</span>
            </div>
          ) : (
            <form id="student-edit-form" onSubmit={handleSave} className="space-y-5">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Linked Siblings */}
              {detail && detail.siblings.length > 0 && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
                    <Users className="h-3.5 w-3.5 text-indigo-600" />
                    <span>
                      Linked Siblings ({detail.siblings.length}) —{" "}
                      {detail.family?.family_code}
                    </span>
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2 text-xs">
                    {detail.siblings.map((sib) => (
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
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Student Name *
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Class &amp; Section ({detail?.activeSessionName ?? "Session"})
                  </label>
                  <select
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    <option value="">Select class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Roll No
                  </label>
                  <input
                    value={rollNo}
                    onChange={(e) => setRollNo(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    {STUDENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s === "active"
                          ? "Active"
                          : s === "tc_issued"
                            ? "TC Issued"
                            : "Discontinued"}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    {STUDENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Gender
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    <option value="">Not specified</option>
                    {STUDENT_GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Father&apos;s Name *
                  </label>
                  <input
                    required
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Mother&apos;s Name
                  </label>
                  <input
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Phone *
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Alt Phone
                  </label>
                  <input
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Aadhaar No
                  </label>
                  <input
                    value={aadhaarNo}
                    onChange={(e) => setAadhaarNo(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Samagra ID
                  </label>
                  <input
                    value={samagraId}
                    onChange={(e) => setSamagraId(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Address
                  </label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    disabled={!canEdit || isSaving}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
              </div>
            </form>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {canEdit ? "Cancel" : "Close"}
          </button>
          {canEdit && (
            <button
              type="submit"
              form="student-edit-form"
              disabled={isSaving || isLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>Save Changes</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
