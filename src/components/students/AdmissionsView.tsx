"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  GraduationCap,
  HeartPulse,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  UserPlus,
  Users,
  Workflow,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { compressImageFile } from "@/lib/utils/compress-image";
import { AdmissionsPipelineTab } from "./AdmissionsPipelineTab";
import type { ClassDirectoryItem } from "@/types/academics";
import {
  STUDENT_BLOOD_GROUPS,
  STUDENT_CATEGORIES,
  STUDENT_GENDERS,
  STUDENT_RELIGIONS,
  type FamilyRecord,
  type StudentSiblingSummary,
} from "@/types/students";

type AdmTab = "basic" | "govt" | "bank" | "parents";

const ADM_TABS: { key: AdmTab; label: string; icon: typeof GraduationCap }[] = [
  { key: "basic", label: "Basic & Academic", icon: GraduationCap },
  { key: "govt", label: "MP Govt & Identity", icon: ShieldCheck },
  { key: "bank", label: "Bank & Concession", icon: CreditCard },
  { key: "parents", label: "Parents & Medical", icon: HeartPulse },
];

interface AdmissionSuccessState {
  id: string;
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
  const isSchoolAdmin =
    profile.role === "school_admin" || profile.role === "clerk";

  const [mainTab, setMainTab] = useState<"pipeline" | "direct">("pipeline");
  const [tab, setTab] = useState<AdmTab>("basic");
  const [classes, setClasses] = useState<ClassDirectoryItem[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState(true);

  // Tab 1: Basic & Academic
  const [classId, setClassId] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [admissionNo, setAdmissionNo] = useState("");
  const [scholarNo, setScholarNo] = useState("");
  const [admissionDate, setAdmissionDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState("Male");
  const [dob, setDob] = useState("");
  const [bloodGroup, setBloodGroup] = useState("");
  const [house, setHouse] = useState("");
  const [previousSchool, setPreviousSchool] = useState("");
  const [prevSchoolContact, setPrevSchoolContact] = useState("");
  const [transportOpted, setTransportOpted] = useState(false);
  const [transportRoute, setTransportRoute] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 2: MP Govt & Identity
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

  // Tab 3: Bank & Concession
  const [bankAccountHolder, setBankAccountHolder] = useState("");
  const [bankAccountNo, setBankAccountNo] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [bankName, setBankName] = useState("");
  const [concessionPercent, setConcessionPercent] = useState("0");

  // Tab 4: Parents & Medical
  const [phone, setPhone] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [motherName, setMotherName] = useState("");
  const [address, setAddress] = useState("");
  const [medicalNotes, setMedicalNotes] = useState("");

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

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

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
    setTab("basic");
    setRollNo("");
    setAdmissionNo("");
    setScholarNo("");
    setFullName("");
    setGender("Male");
    setDob("");
    setBloodGroup("");
    setHouse("");
    setPreviousSchool("");
    setPrevSchoolContact("");
    setTransportOpted(false);
    setTransportRoute("");
    setPhotoFile(null);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(null);
    setApaarId("");
    setPenNo("");
    setSamagraId("");
    setFamilySamagraId("");
    setAadhaarNo("");
    setNameAsPerAadhaar("");
    setCaste("");
    setCategory("General");
    setReligion("");
    setNationality("Indian");
    setBankAccountHolder("");
    setBankAccountNo("");
    setBankIfsc("");
    setBankName("");
    setConcessionPercent("0");
    setPhone("");
    setAltPhone("");
    setFatherName("");
    setMotherName("");
    setAddress("");
    setMedicalNotes("");
    setMatchedFamily(null);
    setMatchedSiblings([]);
    setUnlinkFamily(false);
    setError(null);
    setSuccess(null);
  }

  async function handlePickPhoto(file: File) {
    const compressed = await compressImageFile(file, "photo");
    setPhotoFile(compressed);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(compressed));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!classId) {
      setTab("basic");
      setError("Please select a class and section.");
      return;
    }
    if (fullName.trim().length < 2) {
      setTab("basic");
      setError("Student full name is required (min 2 chars).");
      return;
    }
    const cleanedAadhaar = aadhaarNo.replace(/[\s-]+/g, "").trim();
    if (cleanedAadhaar && !/^\d{12}$/.test(cleanedAadhaar)) {
      setTab("govt");
      setError("Aadhaar number must be exactly 12 digits.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(normalizeTenDigit(phone))) {
      setTab("parents");
      setError("Primary mobile must be a valid 10-digit Indian number.");
      return;
    }
    if (fatherName.trim().length < 2) {
      setTab("parents");
      setError("Father's name is required.");
      return;
    }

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
          scholar_no: scholarNo.trim() || undefined,
          admission_date: admissionDate,
          full_name: fullName.trim(),
          gender,
          dob: dob || undefined,
          blood_group: bloodGroup || undefined,
          house: house.trim() || undefined,
          previous_school: previousSchool.trim() || undefined,
          prev_school_contact: prevSchoolContact.trim() || undefined,
          transport_opted: transportOpted,
          transport_route: transportRoute.trim() || undefined,
          apaar_id: apaarId.trim() || undefined,
          pen_no: penNo.trim() || undefined,
          samagra_id: samagraId.trim() || undefined,
          family_samagra_id: familySamagraId.trim() || undefined,
          aadhaar_no: cleanedAadhaar || undefined,
          name_as_per_aadhaar: nameAsPerAadhaar.trim() || undefined,
          caste: caste.trim() || undefined,
          category,
          religion: religion.trim() || undefined,
          nationality: nationality.trim() || "Indian",
          bank_account_holder: bankAccountHolder.trim() || undefined,
          bank_account_no: bankAccountNo.trim() || undefined,
          bank_ifsc: bankIfsc.trim().toUpperCase() || undefined,
          bank_name: bankName.trim() || undefined,
          concession_percent: Number(concessionPercent) || 0,
          phone: phone.trim(),
          alt_phone: altPhone.trim() || undefined,
          father_name: fatherName.trim(),
          mother_name: motherName.trim() || undefined,
          address: address.trim() || undefined,
          medical_notes: medicalNotes.trim() || undefined,
          family_id:
            matchedFamily && !unlinkFamily ? matchedFamily.id : undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        student?: { id: string; admission_no: string; full_name: string };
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

      let photoWarning = "";
      if (photoFile) {
        const fd = new FormData();
        fd.append("file", photoFile);
        fd.append("targetType", "student");
        fd.append("targetId", data.student.id);
        const pRes = await fetch("/api/school/id-cards/photo", {
          method: "POST",
          body: fd,
        });
        if (!pRes.ok) {
          photoWarning = "Student admitted, but photo upload failed — retry from Directory.";
        }
      }

      setSuccess({
        id: data.student.id,
        admissionNo: data.student.admission_no,
        studentName: data.student.full_name,
        classLabel: `${data.className ?? ""} - ${data.classSection ?? ""}`,
        sessionName: data.sessionName ?? activeSession?.name ?? "",
        familyCode: data.family?.family_code ?? "",
        familyCreated: Boolean(data.familyCreated),
        auditWarning: photoWarning || data.auditWarning,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error submitting admission."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const currentTabIdx = ADM_TABS.findIndex((t) => t.key === tab);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Admissions &amp; Pipeline
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track multi-stage registrations with fee receipts and 1-click
            student conversion, or use the quick direct admission form.
          </p>
        </div>

        <Link
          href="/dashboard/students"
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
        >
          <Users className="h-4 w-4 text-slate-500" />
          <span>Students Directory</span>
        </Link>
      </div>

      {isSchoolAdmin && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setMainTab("pipeline")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              mainTab === "pipeline"
                ? "bg-[#0F172A] text-white shadow-xs dark:bg-indigo-600"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Workflow className="h-4 w-4" />
            <span>Admissions Pipeline</span>
          </button>
          <button
            type="button"
            onClick={() => setMainTab("direct")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              mainTab === "direct"
                ? "bg-[#0F172A] text-white shadow-xs dark:bg-indigo-600"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <UserPlus className="h-4 w-4" />
            <span>Quick Direct Admission</span>
          </button>
        </div>
      )}

      {!isSchoolAdmin ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="h-4 w-4 shrink-0 text-amber-600" />
          <span>Only School Admin or Clerk accounts can manage admissions.</span>
        </div>
      ) : mainTab === "pipeline" ? (
        <AdmissionsPipelineTab />
      ) : success ? (
        <section className="erp-card space-y-5 rounded-2xl border-emerald-200 p-6 sm:p-8">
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
              className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Admit Another Student</span>
            </button>
            <Link
              href="/dashboard/students"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Users className="h-4 w-4 text-slate-500" />
              <span>View Students Directory</span>
            </Link>
          </div>
        </section>
      ) : (
        <form onSubmit={handleSubmit} className="erp-card overflow-hidden rounded-2xl">
          {/* 4-Tab Bar */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50/80 p-3">
            {ADM_TABS.map((t, idx) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-[#0F172A] text-white shadow-xs"
                      : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                      active ? "bg-white/20" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-5 p-6">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 sm:text-sm"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <p>{error}</p>
              </div>
            )}

            {/* TAB 1: BASIC & ACADEMIC */}
            {tab === "basic" && (
              <div className="space-y-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-slate-50">
                      {photoPreview ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={photoPreview}
                          alt="Preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <Camera className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div>
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handlePickPhoto(f);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {photoFile ? "Change Photo" : "Upload Passport Photo"}
                      </button>
                      <p className="mt-1 text-[10px] text-slate-500">
                        Auto-compressed (400px JPG) before upload.
                      </p>
                    </div>
                  </div>
                  <div className="sm:ml-auto rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                    <span className="text-slate-500">Session: </span>
                    <strong className="text-slate-900">
                      {activeSession?.name ?? "Not set"}
                    </strong>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Student Full Name *
                    </label>
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Aarav Sharma"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Class &amp; Section *
                    </label>
                    <select
                      value={classId}
                      onChange={(e) => setClassId(e.target.value)}
                      disabled={isLoadingClasses || isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Admission No
                    </label>
                    <input
                      value={admissionNo}
                      onChange={(e) =>
                        setAdmissionNo(e.target.value.toUpperCase())
                      }
                      placeholder="Auto (ADM-2026-0001)"
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Scholar No
                    </label>
                    <input
                      value={scholarNo}
                      onChange={(e) => setScholarNo(e.target.value)}
                      placeholder="MP Scholar Register No"
                      disabled={isSubmitting}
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
                      placeholder="Optional"
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      disabled={isSubmitting}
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
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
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
                      disabled={isSubmitting}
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
                      placeholder="Red / Blue / Green"
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Admission Date *
                    </label>
                    <input
                      type="date"
                      value={admissionDate}
                      onChange={(e) => setAdmissionDate(e.target.value)}
                      disabled={isSubmitting}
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
                      disabled={isSubmitting}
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
                      disabled={isSubmitting}
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={transportOpted}
                        onChange={(e) => setTransportOpted(e.target.checked)}
                        className="h-4 w-4 rounded accent-indigo-600"
                      />
                      <span>Transport Opted</span>
                    </label>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Transport Route
                    </label>
                    <input
                      value={transportRoute}
                      onChange={(e) => setTransportRoute(e.target.value)}
                      disabled={isSubmitting || !transportOpted}
                      placeholder="Route name / stop"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: MP GOVT & IDENTITY */}
            {tab === "govt" && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    APAAR ID
                  </label>
                  <input
                    value={apaarId}
                    onChange={(e) => setApaarId(e.target.value)}
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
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
                    placeholder="Optional"
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {STUDENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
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
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            {/* TAB 3: BANK & CONCESSION */}
            {tab === "bank" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Account Holder Name
                  </label>
                  <input
                    value={bankAccountHolder}
                    onChange={(e) => setBankAccountHolder(e.target.value)}
                    disabled={isSubmitting}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Bank Account No
                  </label>
                  <input
                    value={bankAccountNo}
                    onChange={(e) => setBankAccountNo(e.target.value)}
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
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
                    disabled={isSubmitting}
                    placeholder="State Bank of India"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Fee Concession %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={concessionPercent}
                    onChange={(e) => setConcessionPercent(e.target.value)}
                    disabled={isSubmitting}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            {/* TAB 4: PARENTS & MEDICAL */}
            {tab === "parents" && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Primary Mobile Number (10-digit) *
                    </label>
                    <div className="relative">
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        disabled={isSubmitting}
                        placeholder="9811223344"
                        className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                      />
                      {isLookingUp && (
                        <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-indigo-500" />
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Existing siblings detected automatically on 10-digit entry.
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Alternate Mobile Number
                    </label>
                    <input
                      value={altPhone}
                      onChange={(e) => setAltPhone(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Optional"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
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
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Father&apos;s Name *
                    </label>
                    <input
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Rajesh Sharma"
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
                      disabled={isSubmitting}
                      placeholder="Sunita Sharma"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Residential Address
                    </label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Street, Area, City, State - PIN"
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Medical / Safeguarding Notes
                    </label>
                    <textarea
                      rows={3}
                      value={medicalNotes}
                      onChange={(e) => setMedicalNotes(e.target.value)}
                      disabled={isSubmitting}
                      placeholder="Allergies, special care instructions, authorized pickup notes..."
                      className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetForm}
                disabled={isSubmitting}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear Form
              </button>
              {currentTabIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setTab(ADM_TABS[currentTabIdx - 1].key)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {currentTabIdx < ADM_TABS.length - 1 && (
                <button
                  type="button"
                  onClick={() => setTab(ADM_TABS[currentTabIdx + 1].key)}
                  className="inline-flex items-center gap-1 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                >
                  Next Section <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting || !classId || !activeSessionId}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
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
          </div>
        </form>
      )}
    </div>
  );
}
