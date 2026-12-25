"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  Building2,
  CalendarCheck2,
  Camera,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  FileCheck2,
  GraduationCap,
  HeartPulse,
  IndianRupee,
  Loader2,
  MessageCircle,
  Pencil,
  Save,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatINR } from "@/lib/fees/calc";
import { compressImageFile } from "@/lib/utils/compress-image";
import {
  formatAadhaarGrouped,
  STUDENT_BLOOD_GROUPS,
  STUDENT_CATEGORIES,
  STUDENT_GENDERS,
  STUDENT_RELIGIONS,
  STUDENT_STATUSES,
  type StudentOverviewResponse,
} from "@/types/students";

export type StudentDrawerInitialMode = "overview" | "edit";
type OverviewTab = "summary" | "fees" | "attendance" | "exams" | "life" | "tc";
type EditTab = "basic" | "govt" | "bank" | "parents";

interface StudentDrawerProps {
  studentId: string | null;
  initialMode?: StudentDrawerInitialMode;
  activeSessionId: string | null;
  classes: { id: string; name: string; section: string }[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

const EDIT_TABS: { key: EditTab; label: string; icon: typeof UserRound }[] = [
  { key: "basic", label: "Basic & Academic", icon: GraduationCap },
  { key: "govt", label: "MP Govt & Identity", icon: ShieldCheck },
  { key: "bank", label: "Bank & Concession", icon: CreditCard },
  { key: "parents", label: "Parents & Medical", icon: HeartPulse },
];

const OVERVIEW_TABS: {
  key: OverviewTab;
  label: string;
  icon: typeof UserRound;
}[] = [
  { key: "summary", label: "Summary", icon: UserRound },
  { key: "fees", label: "Fees", icon: IndianRupee },
  { key: "attendance", label: "Attendance", icon: CalendarCheck2 },
  { key: "exams", label: "Exams", icon: Award },
  { key: "life", label: "Life & Conduct", icon: HeartPulse },
  { key: "tc", label: "TC History", icon: FileCheck2 },
];

function StatusPill({ status }: { status: string }) {
  const cls =
    status === "active"
      ? "border-emerald-300/60 bg-emerald-500/20 text-emerald-100"
      : status === "tc_issued"
        ? "border-amber-300/60 bg-amber-500/20 text-amber-100"
        : "border-rose-300/60 bg-rose-500/20 text-rose-100";
  const label =
    status === "active"
      ? "Active"
      : status === "tc_issued"
        ? "TC Issued"
        : status === "discontinued"
          ? "Discontinued"
          : status;
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${cls}`}
    >
      {label}
    </span>
  );
}

function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string | number | null | undefined;
  mono?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p
        className={`mt-0.5 truncate text-xs font-semibold text-slate-900 ${
          mono ? "font-mono" : ""
        }`}
      >
        {value !== null && value !== undefined && String(value).trim() !== ""
          ? String(value)
          : "—"}
      </p>
    </div>
  );
}

export function StudentDrawer({
  studentId,
  initialMode = "overview",
  activeSessionId,
  classes,
  canEdit,
  onClose,
  onSaved,
}: StudentDrawerProps) {
  const [mode, setMode] = useState<StudentDrawerInitialMode>(initialMode);
  const [overviewTab, setOverviewTab] = useState<OverviewTab>("summary");
  const [editTab, setEditTab] = useState<EditTab>("basic");

  const [overview, setOverview] = useState<StudentOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [revealAadhaar, setRevealAadhaar] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Edit form state (4 tabs)
  const [fullName, setFullName] = useState("");
  const [scholarNo, setScholarNo] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [classId, setClassId] = useState("");
  const [status, setStatus] = useState("active");
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState("");
  const [admissionDate, setAdmissionDate] = useState("");
  const [bloodGroup, setBloodGroup] = useState("");
  const [house, setHouse] = useState("");
  const [previousSchool, setPreviousSchool] = useState("");
  const [prevSchoolContact, setPrevSchoolContact] = useState("");
  const [transportOpted, setTransportOpted] = useState(false);
  const [transportRoute, setTransportRoute] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  // MP Govt & Identity
  const [apaarId, setApaarId] = useState("");
  const [penNo, setPenNo] = useState("");
  const [samagraId, setSamagraId] = useState("");
  const [familySamagraId, setFamilySamagraId] = useState("");
  const [aadhaarNo, setAadhaarNo] = useState("");
  const [nameAsPerAadhaar, setNameAsPerAadhaar] = useState("");
  const [caste, setCaste] = useState("");
  const [category, setCategory] = useState("General");
  const [religion, setReligion] = useState("");
  const [nationality, setNationality] = useState("Indian");

  // Bank & Concession
  const [bankAccountHolder, setBankAccountHolder] = useState("");
  const [bankAccountNo, setBankAccountNo] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [bankName, setBankName] = useState("");
  const [concessionPercent, setConcessionPercent] = useState("0");

  // Parents & Medical
  const [fatherName, setFatherName] = useState("");
  const [motherName, setMotherName] = useState("");
  const [phone, setPhone] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [address, setAddress] = useState("");
  const [medicalNotes, setMedicalNotes] = useState("");

  useEffect(() => {
    if (studentId) {
      setMode(initialMode === "edit" && canEdit ? "edit" : "overview");
      setOverviewTab("summary");
      setEditTab("basic");
      setRevealAadhaar(false);
      setToast(null);
    }
  }, [studentId, initialMode, canEdit]);

  const hydrateForm = useCallback((data: StudentOverviewResponse) => {
    const s = data.student;
    setFullName(s.full_name ?? "");
    setScholarNo(s.scholar_no ?? "");
    setRollNo(data.enrollment?.roll_no ?? "");
    setClassId(data.enrollment?.class_id ?? "");
    setStatus(s.status ?? "active");
    setGender(s.gender ?? "");
    setDob(s.dob ?? "");
    setAdmissionDate(s.admission_date ?? "");
    setBloodGroup(s.blood_group ?? "");
    setHouse(s.house ?? "");
    setPreviousSchool(s.previous_school ?? "");
    setPrevSchoolContact(s.prev_school_contact ?? "");
    setTransportOpted(Boolean(s.transport_opted));
    setTransportRoute(s.transport_route ?? "");
    setPhotoUrl(s.photo_url ?? null);

    setApaarId(s.apaar_id ?? "");
    setPenNo(s.pen_no ?? "");
    setSamagraId(s.samagra_id ?? "");
    setFamilySamagraId(s.family_samagra_id ?? "");
    setAadhaarNo(s.aadhaar_restricted ? "" : s.aadhaar_no ?? "");
    setNameAsPerAadhaar(s.name_as_per_aadhaar ?? "");
    setCaste(s.caste ?? "");
    setCategory(s.category ?? "General");
    setReligion(s.religion ?? "");
    setNationality(s.nationality ?? "Indian");

    setBankAccountHolder(s.bank_account_holder ?? "");
    setBankAccountNo(s.bank_account_no ?? "");
    setBankIfsc(s.bank_ifsc ?? "");
    setBankName(s.bank_name ?? "");
    setConcessionPercent(String(s.concession_percent ?? 0));

    setFatherName(s.father_name ?? "");
    setMotherName(s.mother_name ?? "");
    setPhone(s.phone ?? "");
    setAltPhone(s.alt_phone ?? "");
    setAddress(s.address ?? "");
    setMedicalNotes(s.medical_notes ?? "");
  }, []);

  const loadOverview = useCallback(async () => {
    if (!studentId) return;
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(
        `/api/school/students/${studentId}/overview${qs}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as Partial<
        StudentOverviewResponse & { error?: string }
      >;
      if (!res.ok || !data.student) {
        setError(
          data.error || `Failed to load student 360° profile (HTTP ${res.status}).`
        );
        return;
      }
      const typed = data as StudentOverviewResponse;
      setOverview(typed);
      hydrateForm(typed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading profile."
      );
    } finally {
      setIsLoading(false);
    }
  }, [studentId, activeSessionId, hydrateForm]);

  useEffect(() => {
    if (!studentId) return;
    void loadOverview();
  }, [studentId, loadOverview]);

  useEffect(() => {
    if (!studentId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [studentId, isSaving, onClose]);

  if (!studentId) return null;

  async function handlePhotoUpload(file: File) {
    if (!studentId || !canEdit) return;
    setIsUploadingPhoto(true);
    setError(null);
    setToast(null);
    try {
      const compressed = await compressImageFile(file, "photo");
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("targetType", "student");
      fd.append("targetId", studentId);
      const res = await fetch("/api/school/id-cards/photo", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        photoUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.photoUrl) {
        setError(json.error || "Failed to upload photo.");
        return;
      }
      setPhotoUrl(json.photoUrl);
      setOverview((prev) =>
        prev ? { ...prev, student: { ...prev.student, photo_url: json.photoUrl! } } : prev
      );
      setToast("Student photo uploaded & compressed.");
      await onSaved("Student photo updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setIsUploadingPhoto(false);
    }
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!studentId) return;
    setError(null);
    setToast(null);
    const cleanedAadhaar = aadhaarNo.replace(/[\s-]+/g, "").trim();
    if (cleanedAadhaar && !/^\d{12}$/.test(cleanedAadhaar)) {
      setEditTab("govt");
      setError("Aadhaar number must be exactly 12 digits.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch(`/api/school/students/${studentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          scholar_no: scholarNo.trim() || null,
          gender: gender || null,
          dob: dob || null,
          admission_date: admissionDate || undefined,
          blood_group: bloodGroup || null,
          house: house.trim() || null,
          previous_school: previousSchool.trim() || null,
          prev_school_contact: prevSchoolContact.trim() || null,
          transport_opted: transportOpted,
          transport_route: transportRoute.trim() || null,
          apaar_id: apaarId.trim() || null,
          pen_no: penNo.trim() || null,
          samagra_id: samagraId.trim() || null,
          family_samagra_id: familySamagraId.trim() || null,
          aadhaar_no: cleanedAadhaar || null,
          name_as_per_aadhaar: nameAsPerAadhaar.trim() || null,
          caste: caste.trim() || null,
          category,
          religion: religion.trim() || null,
          nationality: nationality.trim() || "Indian",
          bank_account_holder: bankAccountHolder.trim() || null,
          bank_account_no: bankAccountNo.trim() || null,
          bank_ifsc: bankIfsc.trim().toUpperCase() || null,
          bank_name: bankName.trim() || null,
          concession_percent: Number(concessionPercent) || 0,
          father_name: fatherName.trim(),
          mother_name: motherName.trim() || null,
          phone: phone.trim(),
          alt_phone: altPhone.trim() || null,
          address: address.trim() || null,
          medical_notes: medicalNotes.trim() || null,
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
      await loadOverview();
      await onSaved(`Updated profile for ${fullName.trim()}.`);
      setToast("Profile saved successfully.");
      setMode("overview");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error saving student."
      );
    } finally {
      setIsSaving(false);
    }
  }

  const s = overview?.student;
  const initials = (s?.full_name || "S")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  const waHref = s?.phone
    ? `https://wa.me/91${s.phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(
        `Namaste ${s.father_name} ji, regarding ${s.full_name} (${s.admission_no}).`
      )}`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Top Hero Header */}
        <div className="bg-gradient-to-br from-[#0B1120] via-[#0F172A] to-[#1E1B4B] px-5 py-4 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-white/10 ring-2 ring-white/20">
                {photoUrl || s?.photo_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={photoUrl || s?.photo_url || ""}
                    alt={s?.full_name ?? "Student"}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-lg font-extrabold text-indigo-200">
                    {initials}
                  </div>
                )}
                {canEdit && (
                  <>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handlePhotoUpload(f);
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      disabled={isUploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      title="Upload student photo"
                      className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/55 py-0.5 text-white hover:bg-black/75"
                    >
                      {isUploadingPhoto ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Camera className="h-3 w-3" />
                      )}
                    </button>
                  </>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-bold">
                    {s?.full_name ?? "Student 360° Profile"}
                  </h2>
                  {s && <StatusPill status={s.status} />}
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-300">
                  {s?.admission_no ?? ""}
                  {s?.scholar_no ? ` · Sch: ${s.scholar_no}` : ""}
                  {overview?.enrollment?.class_label
                    ? ` · ${overview.enrollment.class_label}`
                    : ""}
                  {overview?.enrollment?.roll_no
                    ? ` (Roll ${overview.enrollment.roll_no})`
                    : ""}
                </p>
                {overview?.family && (
                  <p className="mt-0.5 text-[11px] text-indigo-200">
                    Family {overview.family.family_code}
                    {overview.siblings.length > 0
                      ? ` · ${overview.siblings.length} sibling${
                          overview.siblings.length === 1 ? "" : "s"
                        }`
                      : ""}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              aria-label="Close drawer"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Quick Jump Action Strip */}
          {s && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  href={`/dashboard/fees?tab=collection&studentId=${encodeURIComponent(s.id)}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                >
                  <IndianRupee className="h-3 w-3" />
                  <span>Collect Fee</span>
                </Link>
                <Link
                  href={`/dashboard/tc?issueFor=${encodeURIComponent(s.id)}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                >
                  <FileCheck2 className="h-3 w-3" />
                  <span>Issue TC</span>
                </Link>
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/35"
                  >
                    <MessageCircle className="h-3 w-3" />
                    <span>WhatsApp Parent</span>
                  </a>
                )}
              </div>

              {canEdit && (
                <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setMode("overview")}
                    className={`rounded-md px-2.5 py-1 transition ${
                      mode === "overview"
                        ? "bg-white text-slate-900"
                        : "text-slate-200 hover:text-white"
                    }`}
                  >
                    360° View
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("edit")}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                      mode === "edit"
                        ? "bg-white text-slate-900"
                        : "text-slate-200 hover:text-white"
                    }`}
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit Profile</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sub-tab bar */}
        {!isLoading && overview && (
          <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 py-2">
            {mode === "overview"
              ? OVERVIEW_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = overviewTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setOverviewTab(tab.key)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-[#0F172A] text-white"
                          : "text-slate-600 hover:bg-slate-200/70"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })
              : EDIT_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = editTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setEditTab(tab.key)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "text-slate-600 hover:bg-slate-200/70"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {toast && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{toast}</span>
            </div>
          )}

          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
              <span>Loading Student 360° profile...</span>
            </div>
          ) : !overview || !s ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Unable to load student details.
            </div>
          ) : mode === "overview" ? (
            /* ================= 360° OVERVIEW MODE ================= */
            <div className="space-y-4">
              {overviewTab === "summary" && (
                <>
                  {/* Quick KPI Row */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Attendance
                      </p>
                      <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
                        {overview.attendance.percentage !== null
                          ? `${overview.attendance.percentage}%`
                          : "—"}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {overview.attendance.present}P / {overview.attendance.absent}A
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Fee Pending
                      </p>
                      <p
                        className={`mt-1 text-lg font-extrabold tabular-nums ${
                          overview.fees.summary.totalPending > 0
                            ? "text-amber-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {overview.fees.restricted
                          ? "Restricted"
                          : formatINR(overview.fees.summary.totalPending)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {overview.fees.restricted
                          ? "Admin / Accounts only"
                          : `Paid ${formatINR(overview.fees.summary.totalPaid)}`}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Exams / Life
                      </p>
                      <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">
                        {overview.examResults.length}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {overview.studentLife.discipline.length} disc. ·{" "}
                        {overview.studentLife.activities.length} act.
                      </p>
                    </div>
                  </div>

                  {/* Academic & Basic */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Academic &amp; Personal
                    </h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <InfoRow label="Admission No" value={s.admission_no} mono />
                      <InfoRow label="Scholar No" value={s.scholar_no} mono />
                      <InfoRow label="Blood Group" value={s.blood_group} />
                      <InfoRow label="DOB" value={s.dob ? formatShortDate(s.dob) : null} />
                      <InfoRow label="Gender" value={s.gender} />
                      <InfoRow label="House" value={s.house} />
                      <InfoRow
                        label="Admission Date"
                        value={formatShortDate(s.admission_date)}
                      />
                      <InfoRow
                        label="Transport"
                        value={
                          s.transport_opted
                            ? s.transport_route || "Opted"
                            : "No"
                        }
                      />
                      <InfoRow
                        label="Previous School"
                        value={s.previous_school}
                      />
                    </div>
                  </div>

                  {/* MP Govt & Identity */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        MP Govt &amp; Identity IDs
                      </h3>
                      {!s.aadhaar_restricted && s.aadhaar_no && (
                        <button
                          type="button"
                          onClick={() => setRevealAadhaar((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                        >
                          {revealAadhaar ? (
                            <>
                              <EyeOff className="h-3 w-3" /> Hide Aadhaar
                            </>
                          ) : (
                            <>
                              <Eye className="h-3 w-3" /> Reveal Aadhaar
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <InfoRow label="APAAR ID" value={s.apaar_id} mono />
                      <InfoRow label="PEN No" value={s.pen_no} mono />
                      <InfoRow label="Samagra ID" value={s.samagra_id} mono />
                      <InfoRow
                        label="Family Samagra"
                        value={s.family_samagra_id}
                        mono
                      />
                      <InfoRow
                        label="Aadhaar No"
                        value={
                          revealAadhaar && !s.aadhaar_restricted
                            ? formatAadhaarGrouped(s.aadhaar_no)
                            : s.aadhaar_masked
                        }
                        mono
                      />
                      <InfoRow
                        label="Name (Aadhaar)"
                        value={s.name_as_per_aadhaar}
                      />
                      <InfoRow label="Category" value={s.category} />
                      <InfoRow label="Caste" value={s.caste} />
                      <InfoRow
                        label="Religion / Nation"
                        value={`${s.religion || "—"} / ${s.nationality || "Indian"}`}
                      />
                    </div>
                  </div>

                  {/* Bank & Concession */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Bank &amp; Concession
                    </h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <InfoRow
                        label="Account Holder"
                        value={s.bank_account_holder}
                      />
                      <InfoRow label="Account No" value={s.bank_account_no} mono />
                      <InfoRow label="IFSC Code" value={s.bank_ifsc} mono />
                      <InfoRow label="Bank Name" value={s.bank_name} />
                      <InfoRow
                        label="Concession %"
                        value={
                          s.concession_percent ? `${s.concession_percent}%` : "0%"
                        }
                      />
                    </div>
                  </div>

                  {/* Family & Siblings */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Parents, Family &amp; Medical
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      <InfoRow label="Father's Name" value={s.father_name} />
                      <InfoRow label="Mother's Name" value={s.mother_name} />
                      <InfoRow label="Primary Phone" value={s.phone} mono />
                      <InfoRow label="Alt Phone" value={s.alt_phone} mono />
                    </div>
                    <InfoRow label="Address" value={s.address} />
                    {s.medical_notes && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-800">
                        <span className="font-bold">Medical / Safeguarding:</span>{" "}
                        {s.medical_notes}
                      </div>
                    )}
                    {overview.siblings.length > 0 && (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
                          <Users className="h-3.5 w-3.5 text-indigo-600" />
                          Linked Siblings ({overview.siblings.length})
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {overview.siblings.map((sib) => (
                            <span
                              key={sib.id}
                              className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800"
                            >
                              {sib.full_name}
                              {sib.class_name
                                ? ` (${sib.class_name}-${sib.class_section})`
                                : ""}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              {overviewTab === "fees" && (
                <div className="space-y-4">
                  {overview.fees.restricted ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                      Fee ledger is visible only to School Admin and Accountant roles.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-2.5">
                        <InfoRow
                          label="Total Payable"
                          value={formatINR(overview.fees.summary.totalNet)}
                        />
                        <InfoRow
                          label="Total Paid"
                          value={formatINR(overview.fees.summary.totalPaid)}
                        />
                        <InfoRow
                          label="Balance Due"
                          value={formatINR(overview.fees.summary.totalPending)}
                        />
                      </div>

                      <div>
                        <h4 className="mb-2 text-xs font-bold text-slate-700">
                          Recent Dues ({overview.fees.dues.length})
                        </h4>
                        {overview.fees.dues.length === 0 ? (
                          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                            No fee dues generated for this session.
                          </p>
                        ) : (
                          <div className="overflow-hidden rounded-xl border border-slate-200">
                            <table className="min-w-full divide-y divide-slate-200 text-xs">
                              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                                <tr>
                                  <th className="px-3 py-2 text-left">Head</th>
                                  <th className="px-3 py-2 text-left">Period</th>
                                  <th className="px-3 py-2 text-right">Due</th>
                                  <th className="px-3 py-2 text-right">Bal</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {overview.fees.dues.map((d) => (
                                  <tr key={d.id}>
                                    <td className="px-3 py-2 font-semibold">
                                      {d.fee_head_name}
                                    </td>
                                    <td className="px-3 py-2 text-slate-500">
                                      {d.billing_period}
                                    </td>
                                    <td className="px-3 py-2 text-right tabular-nums">
                                      {formatINR(d.net_amount)}
                                    </td>
                                    <td className="px-3 py-2 text-right font-bold tabular-nums text-amber-700">
                                      {formatINR(d.balance_amount)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      <div>
                        <h4 className="mb-2 text-xs font-bold text-slate-700">
                          Recent Receipts ({overview.fees.receipts.length})
                        </h4>
                        {overview.fees.receipts.length === 0 ? (
                          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                            No fee receipts recorded yet.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {overview.fees.receipts.map((r) => (
                              <Link
                                key={r.id}
                                href={`/dashboard/fees/receipt/${r.id}`}
                                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs hover:bg-slate-50"
                              >
                                <div>
                                  <p className="font-mono font-bold text-slate-900">
                                    {r.receipt_no}
                                  </p>
                                  <p className="text-[10px] text-slate-500">
                                    {formatShortDate(r.payment_date)} ·{" "}
                                    {r.payment_mode.toUpperCase()}
                                  </p>
                                </div>
                                <span className="font-bold tabular-nums text-emerald-700">
                                  {formatINR(r.total_amount)}
                                </span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {overviewTab === "attendance" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-5 gap-2 text-center">
                    <InfoRow label="Present" value={overview.attendance.present} />
                    <InfoRow label="Absent" value={overview.attendance.absent} />
                    <InfoRow label="Half-Day" value={overview.attendance.half_day} />
                    <InfoRow label="Late/Leave" value={overview.attendance.late + overview.attendance.leave} />
                    <InfoRow
                      label="Att. %"
                      value={
                        overview.attendance.percentage !== null
                          ? `${overview.attendance.percentage}%`
                          : "—"
                      }
                    />
                  </div>
                  {overview.attendance.lastAttendanceDate && (
                    <p className="text-xs text-slate-600">
                      Last Attended:{" "}
                      <strong className="text-slate-900">
                        {formatShortDate(overview.attendance.lastAttendanceDate)}
                      </strong>
                    </p>
                  )}
                  <div className="space-y-1.5">
                    {overview.attendance.recent.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                        No attendance entries recorded in this session.
                      </p>
                    ) : (
                      overview.attendance.recent.map((row, idx) => (
                        <div
                          key={`${row.attendance_date}-${idx}`}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-slate-800">
                            {formatShortDate(row.attendance_date)}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                            {row.status.replace("_", " ")}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {overviewTab === "exams" && (
                <div className="space-y-3">
                  {overview.examResults.length === 0 ? (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      No exam marks recorded for this student yet.
                    </p>
                  ) : (
                    overview.examResults.map((ex) => (
                      <div
                        key={ex.exam_id}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2.5">
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {ex.exam_name}
                            </p>
                            <p className="text-[10px] uppercase text-slate-500">
                              {ex.exam_type} · {ex.status}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-extrabold tabular-nums text-indigo-700">
                              {ex.total_obtained}/{ex.total_max}
                            </p>
                            <p className="text-[10px] font-semibold text-slate-600">
                              {ex.percentage !== null ? `${ex.percentage}%` : "—"}{" "}
                              {ex.grade ? `· ${ex.grade}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="divide-y divide-slate-100 px-3.5">
                          {ex.subjects.map((sub, i) => (
                            <div
                              key={i}
                              className="flex items-center justify-between py-1.5 text-xs"
                            >
                              <span className="font-medium text-slate-700">
                                {sub.subject_name}
                              </span>
                              <span className="font-mono font-semibold text-slate-900">
                                {sub.is_absent
                                  ? "AB"
                                  : `${sub.total_marks ?? 0}/${sub.max_marks}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {overviewTab === "life" && (
                <div className="space-y-4">
                  <div>
                    <h4 className="mb-1.5 text-xs font-bold text-slate-700">
                      Discipline Incidents ({overview.studentLife.discipline.length})
                    </h4>
                    {overview.studentLife.discipline.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                        Clean record — no discipline incidents.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {overview.studentLife.discipline.map((d) => (
                          <div
                            key={d.id}
                            className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs"
                          >
                            <div className="flex justify-between font-bold text-slate-900">
                              <span>{d.title}</span>
                              <span className="text-[10px] uppercase text-rose-700">
                                {d.severity}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {formatShortDate(d.incident_date)} · {d.category}
                              {d.action_taken ? ` · ${d.action_taken}` : ""}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="mb-1.5 text-xs font-bold text-slate-700">
                      Conduct Evaluations ({overview.studentLife.conduct.length})
                    </h4>
                    {overview.studentLife.conduct.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                        No conduct evaluations yet.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {overview.studentLife.conduct.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">
                                {c.term} · {c.rating}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {formatShortDate(c.record_date)}
                                {c.behavior_note ? ` · ${c.behavior_note}` : ""}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="mb-1.5 text-xs font-bold text-slate-700">
                      Activities &amp; Achievements ({overview.studentLife.activities.length})
                    </h4>
                    {overview.studentLife.activities.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                        No extracurricular activities logged.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {overview.studentLife.activities.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                          >
                            <p className="font-semibold text-slate-900">
                              {a.activity_name} ({a.level})
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {formatShortDate(a.activity_date)} · {a.category}
                              {a.achievement ? ` · ${a.achievement}` : ""}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {overviewTab === "tc" && (
                <div className="space-y-2">
                  {overview.tcHistory.length === 0 ? (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      No TC, Bonafide, or Character certificates issued yet.
                    </p>
                  ) : (
                    overview.tcHistory.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {t.tc_number}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                              {t.doc_type}
                            </span>
                            {t.reinstated_at && (
                              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                                Reinstated
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            Issued {formatShortDate(t.issue_date)}
                            {t.discontinuation_category
                              ? ` · ${t.discontinuation_category}`
                              : ""}
                          </p>
                          {t.reinstate_reason && (
                            <p className="mt-0.5 text-[10px] text-indigo-700">
                              Reinstate reason: {t.reinstate_reason}
                            </p>
                          )}
                        </div>
                        <Link
                          href={`/dashboard/tc/print/${t.id}`}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Print
                        </Link>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            /* ================= 4-TAB EDIT PROFILE MODE ================= */
            <form id="student-edit-form" onSubmit={handleSave} className="space-y-4">
              {editTab === "basic" && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Student Full Name *
                    </label>
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Scholar No
                    </label>
                    <input
                      value={scholarNo}
                      onChange={(e) => setScholarNo(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Roll No
                    </label>
                    <input
                      value={rollNo}
                      onChange={(e) => setRollNo(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Class &amp; Section
                    </label>
                    <select
                      value={classId}
                      onChange={(e) => setClassId(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                      Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {STUDENT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st === "active"
                            ? "Active"
                            : st === "tc_issued"
                              ? "TC Issued"
                              : "Discontinued"}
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
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Gender
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                      Blood Group
                    </label>
                    <select
                      value={bloodGroup}
                      onChange={(e) => setBloodGroup(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Select</option>
                      {STUDENT_BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      House
                    </label>
                    <input
                      value={house}
                      onChange={(e) => setHouse(e.target.value)}
                      disabled={isSaving}
                      placeholder="Red / Blue / Tagore"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Admission Date
                    </label>
                    <input
                      type="date"
                      value={admissionDate}
                      onChange={(e) => setAdmissionDate(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Previous School
                    </label>
                    <input
                      value={previousSchool}
                      onChange={(e) => setPreviousSchool(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Prev School Contact
                    </label>
                    <input
                      value={prevSchoolContact}
                      onChange={(e) => setPrevSchoolContact(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={transportOpted}
                        onChange={(e) => setTransportOpted(e.target.checked)}
                        className="h-4 w-4 rounded accent-indigo-600"
                      />
                      <span>Transport / Bus Opted</span>
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Transport Route
                    </label>
                    <input
                      value={transportRoute}
                      onChange={(e) => setTransportRoute(e.target.value)}
                      disabled={isSaving || !transportOpted}
                      placeholder="e.g. Route 2 - Morod Road"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                </div>
              )}

              {editTab === "govt" && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      APAAR ID
                    </label>
                    <input
                      value={apaarId}
                      onChange={(e) => setApaarId(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      PEN No (UDISE+)
                    </label>
                    <input
                      value={penNo}
                      onChange={(e) => setPenNo(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Samagra ID (Member)
                    </label>
                    <input
                      value={samagraId}
                      onChange={(e) => setSamagraId(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Family Samagra ID
                    </label>
                    <input
                      value={familySamagraId}
                      onChange={(e) => setFamilySamagraId(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Aadhaar No (12 digits)
                    </label>
                    <input
                      value={aadhaarNo}
                      onChange={(e) => setAadhaarNo(e.target.value)}
                      maxLength={14}
                      placeholder="12 digits"
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Name As Per Aadhaar
                    </label>
                    <input
                      value={nameAsPerAadhaar}
                      onChange={(e) => setNameAsPerAadhaar(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                      Caste / Sub-Caste
                    </label>
                    <input
                      value={caste}
                      onChange={(e) => setCaste(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Religion
                    </label>
                    <select
                      value={religion}
                      onChange={(e) => setReligion(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Select</option>
                      {STUDENT_RELIGIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Nationality
                    </label>
                    <input
                      value={nationality}
                      onChange={(e) => setNationality(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {editTab === "bank" && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-800 flex items-center gap-2">
                    <Building2 className="h-4 w-4 shrink-0" />
                    <span>Used for MP Scholarship Portal &amp; DBT verification.</span>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Account Holder Name
                    </label>
                    <input
                      value={bankAccountHolder}
                      onChange={(e) => setBankAccountHolder(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Account No
                    </label>
                    <input
                      value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      IFSC Code
                    </label>
                    <input
                      value={bankIfsc}
                      onChange={(e) =>
                        setBankIfsc(e.target.value.toUpperCase())
                      }
                      maxLength={11}
                      placeholder="SBIN0001234"
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Bank Name
                    </label>
                    <input
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      disabled={isSaving}
                      placeholder="State Bank of India"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Concession %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={concessionPercent}
                      onChange={(e) => setConcessionPercent(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {editTab === "parents" && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Father&apos;s Name *
                    </label>
                    <input
                      required
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Mother&apos;s Name
                    </label>
                    <input
                      value={motherName}
                      onChange={(e) => setMotherName(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Primary Phone *
                    </label>
                    <input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Alternate Phone
                    </label>
                    <input
                      value={altPhone}
                      onChange={(e) => setAltPhone(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Residential Address
                    </label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      disabled={isSaving}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Medical / Allergies / Safeguarding Notes
                    </label>
                    <textarea
                      rows={3}
                      value={medicalNotes}
                      onChange={(e) => setMedicalNotes(e.target.value)}
                      disabled={isSaving}
                      placeholder="Allergies, special care instructions, authorized pickup notes..."
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {mode === "edit" ? "Cancel" : "Close"}
          </button>
          {mode === "edit" && canEdit && (
            <button
              type="submit"
              form="student-edit-form"
              disabled={isSaving || isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>Save Changes</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
