"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  AlertCircle,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronRight,
  KeyRound,
  Loader2,
  Moon,
  Pencil,
  Phone,
  Save,
  Search,
  Sun,
  Users,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { useTeacherContext } from "@/components/teacher/TeacherAppShell";
import { useTheme } from "@/components/theme/ThemeProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { toTitleCase } from "@/lib/format/text";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { compressImageFile } from "@/lib/utils/compress-image";
import { STUDENT_BLOOD_GROUPS, STUDENT_RELIGIONS } from "@/types/students";
import { buildWhatsAppUrl, formatTime12h } from "@/types/sprint4c";
import type { TeacherHomeResponse } from "@/types/teacher-app";
import type { AdminParentPtmBookingItem } from "@/types/portal";

interface StudentItem {
  id: string;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  class_label: string;
  roll_no: string | null;
  photo_url: string | null;
  is_class_teacher: boolean;
  blood_group: string | null;
  scholar_no: string | null;
  apaar_id: string | null;
  pen_no: string | null;
  samagra_id: string | null;
  family_samagra_id: string | null;
  aadhaar_no: string | null;
  name_as_per_aadhaar: string | null;
  caste: string | null;
  religion: string | null;
  bank_account_holder: string | null;
  bank_account_no: string | null;
  bank_ifsc: string | null;
  bank_name: string | null;
  address: string | null;
}

const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function TeacherMorePage() {
  const sp = useSearchParams();
  const { school, teacher, profile, session, setTeacherPhotoUrl, triggerRefresh } =
    useTeacherContext();
  const { resolvedTheme, toggleLightDark } = useTheme();

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<string | null>(null);
  const [avatarErr, setAvatarErr] = useState<string | null>(null);

  const [section, setSection] = useState<
    "menu" | "students" | "timetable" | "ptm" | "password"
  >(sp.get("view") === "timetable" ? "timetable" : sp.get("view") === "ptm" ? "ptm" : "menu");
  const [ptmNotesDraft, setPtmNotesDraft] = useState<Record<string, string>>({});
  const [ptmBusyId, setPtmBusyId] = useState<string | null>(null);
  const [ptmToast, setPtmToast] = useState<string | null>(null);
  const [ptmErr, setPtmErr] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [pw, setPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  // Class-teacher student edit & photo upload state
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [stuToast, setStuToast] = useState<string | null>(null);
  const [stuErr, setStuErr] = useState<string | null>(null);
  const [editingStudent, setEditingStudent] = useState<StudentItem | null>(null);
  const [isSavingStu, setIsSavingStu] = useState(false);
  const [editForm, setEditForm] = useState({
    blood_group: "",
    scholar_no: "",
    apaar_id: "",
    pen_no: "",
    samagra_id: "",
    family_samagra_id: "",
    aadhaar_no: "",
    name_as_per_aadhaar: "",
    caste: "",
    religion: "",
    bank_account_holder: "",
    bank_account_no: "",
    bank_ifsc: "",
    bank_name: "",
    address: "",
  });

  const { data: homeData } = useSWR<TeacherHomeResponse>("/api/teacher/home");
  const {
    data: ptmData,
    isLoading: ptmLoading,
    mutate: mutatePtm,
  } = useSWR<{ requests?: AdminParentPtmBookingItem[]; pendingCount?: number }>(
    "/api/school/ptm/requests"
  );
  const ptmRequests = ptmData?.requests ?? [];
  const ptmPendingCount = ptmData?.pendingCount ?? 0;
  const studentsKey =
    section === "students"
      ? `/api/teacher/students?search=${encodeURIComponent(search.trim())}`
      : null;
  const {
    data: stuData,
    isLoading: stuLoading,
    mutate: mutateStudents,
  } = useSWR<{ students?: StudentItem[] }>(studentsKey);

  const students = stuData?.students ?? [];
  const timetable = homeData?.weeklyTimetable ?? [];
  const initials = (teacher.full_name || "T").slice(0, 1).toUpperCase();

  function openEditModal(s: StudentItem) {
    setStuErr(null);
    setEditingStudent(s);
    setEditForm({
      blood_group: s.blood_group ?? "",
      scholar_no: s.scholar_no ?? "",
      apaar_id: s.apaar_id ?? "",
      pen_no: s.pen_no ?? "",
      samagra_id: s.samagra_id ?? "",
      family_samagra_id: s.family_samagra_id ?? "",
      aadhaar_no: s.aadhaar_no ?? "",
      name_as_per_aadhaar: s.name_as_per_aadhaar ?? "",
      caste: s.caste ?? "",
      religion: s.religion ?? "",
      bank_account_holder: s.bank_account_holder ?? "",
      bank_account_no: s.bank_account_no ?? "",
      bank_ifsc: s.bank_ifsc ?? "",
      bank_name: s.bank_name ?? "",
      address: s.address ?? "",
    });
  }

  async function handleSelfPhotoUpload(file: File) {
    setAvatarErr(null);
    setAvatarMsg(null);
    if (!file.type.startsWith("image/")) {
      setAvatarErr("Please select a valid image file.");
      return;
    }
    setAvatarUploading(true);
    try {
      const compressed = await compressImageFile(file, "photo");
      const fd = new FormData();
      fd.append("file", compressed);
      const res = await fetch("/api/teacher/profile/photo", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        photoUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.photoUrl) {
        setAvatarErr(json.error || "Failed to update profile photo.");
        return;
      }
      setTeacherPhotoUrl(json.photoUrl);
      triggerRefresh();
      setAvatarMsg("Profile photo updated!");
    } catch (err) {
      setAvatarErr(
        err instanceof Error ? err.message : "Failed to upload profile photo."
      );
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handlePhotoUpload(studentId: string, file: File) {
    setStuErr(null);
    setStuToast(null);
    setUploadingId(studentId);
    try {
      const compressed = await compressImageFile(file, "photo");
      const fd = new FormData();
      fd.append("file", compressed);
      const res = await fetch(`/api/teacher/students/${studentId}`, {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        photoUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.photoUrl) {
        setStuErr(json.error || "Photo upload failed.");
        return;
      }
      setStuToast("Student photo updated!");
      await mutateStudents();
    } catch (err) {
      setStuErr(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingId(null);
    }
  }

  async function handleSaveStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setStuErr(null);
    setStuToast(null);

    const cleanedAadhaar = editForm.aadhaar_no.replace(/[\s-]+/g, "").trim();
    if (cleanedAadhaar && !/^\d{12}$/.test(cleanedAadhaar)) {
      setStuErr("Aadhaar number must be exactly 12 digits.");
      return;
    }

    setIsSavingStu(true);
    try {
      const res = await fetch(`/api/teacher/students/${editingStudent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editForm,
          aadhaar_no: cleanedAadhaar,
          bank_ifsc: editForm.bank_ifsc.trim().toUpperCase(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStuErr(json.error || "Failed to update student.");
        return;
      }
      setStuToast(`Updated ${toTitleCase(editingStudent.full_name)}.`);
      setEditingStudent(null);
      await mutateStudents();
    } catch (err) {
      setStuErr(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setIsSavingStu(false);
    }
  }

  async function handleUpdatePtm(
    id: string,
    payload: { status?: string; teacher_notes?: string }
  ) {
    setPtmBusyId(id);
    setPtmToast(null);
    setPtmErr(null);
    try {
      const res = await fetch(`/api/school/ptm/requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPtmErr(json.error || "Failed to update PTM request.");
        return;
      }
      setPtmToast(
        payload.status ? `Marked as ${payload.status}.` : "Notes saved."
      );
      await mutatePtm();
    } finally {
      setPtmBusyId(null);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    if (pw.length < 8) {
      setPwErr("Password must be at least 8 characters.");
      return;
    }
    const supabase = createBrowserSupabase();
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) setPwErr(error.message);
    else {
      setPw("");
      setPwMsg("Password updated successfully!");
    }
  }

  return (
    <div className="space-y-4">
      {/* Dark Navy Rounded Profile Hero Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#111827] to-[#1E1B4B] p-5 text-white shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-indigo-500/25 blur-3xl"
        />
        <div className="relative flex items-center gap-3.5">
          <div className="relative shrink-0">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-xl font-black text-white ring-2 ring-white/30">
              {teacher.photo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={teacher.photo_url}
                  alt={teacher.full_name}
                  className="h-full w-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
            <label
              title="Update profile photo"
              aria-label="Update profile photo"
              className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-[#0F172A] bg-indigo-600 text-white shadow-md transition hover:bg-indigo-500 active:scale-95"
            >
              {avatarUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={avatarUploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSelfPhotoUpload(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-extrabold tracking-tight">
              {toTitleCase(teacher.full_name)}
            </h1>
            <p className="truncate text-xs text-slate-300">{profile.email}</p>
            <p className="mt-0.5 font-mono text-[10px] font-bold text-indigo-300">
              {teacher.emp_code} · {toTitleCase(school.name)} ({session.name})
            </p>
            {avatarMsg && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                {avatarMsg}
              </p>
            )}
            {avatarErr && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                <AlertCircle className="h-3 w-3" />
                {avatarErr}
              </p>
            )}
          </div>
        </div>

        {/* 3-Column Glass Stat Strip */}
        <div className="relative mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/[0.08] p-3 text-center ring-1 ring-inset ring-white/10 backdrop-blur">
          <div>
            <p className="text-lg font-extrabold tabular-nums">
              {homeData?.snapshot.assignedClassesCount ?? 0}
            </p>
            <p className="text-[10px] text-slate-300">Classes</p>
          </div>
          <div className="border-x border-white/10">
            <p className="text-lg font-extrabold tabular-nums">
              {homeData?.snapshot.myStudentsCount ?? 0}
            </p>
            <p className="text-[10px] text-slate-300">Students</p>
          </div>
          <div>
            <p className="text-lg font-extrabold tabular-nums">
              {homeData?.snapshot.weeklyPeriodsCount ?? 0}
            </p>
            <p className="text-[10px] text-slate-300">Periods/wk</p>
          </div>
        </div>
      </section>

      {section !== "menu" && (
        <button
          type="button"
          onClick={() => setSection("menu")}
          className="text-xs font-bold text-[#3B5BFD]"
        >
          ← Back to Profile Menu
        </button>
      )}

      {/* Main Profile Menu Cards */}
      {section === "menu" && (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setSection("students")}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <Users className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  My Students Directory
                </span>
                <span className="block text-[11px] text-slate-500">
                  Contacts, MP ID edit &amp; camera photo upload
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSection("ptm")}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <CalendarClock className="h-5 w-5" />
              </span>
              <span>
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  PTM Requests
                  {ptmPendingCount > 0 && (
                    <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                      {ptmPendingCount}
                    </span>
                  )}
                </span>
                <span className="block text-[11px] text-slate-500">
                  Confirm parent portal meeting bookings
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSection("timetable")}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[#3B5BFD]">
                <CalendarClock className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Full Weekly Timetable
                </span>
                <span className="block text-[11px] text-slate-500">
                  Complete Mon–Sat schedule
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={toggleLightDark}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                {resolvedTheme === "dark" ? (
                  <Sun className="h-5 w-5" />
                ) : (
                  <Moon className="h-5 w-5" />
                )}
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Appearance: {resolvedTheme === "dark" ? "Dark" : "Light"}
                </span>
                <span className="block text-[11px] text-slate-500">
                  Tap to switch theme mode
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => setSection("password")}
            className="erp-card flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[0.99]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <KeyRound className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  Change Password
                </span>
                <span className="block text-[11px] text-slate-500">
                  Update your login credentials
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <div className="pt-1">
            <LogoutButton variant="light" fullWidth />
          </div>
        </div>
      )}

      {/* My Students Directory (with Class-Teacher MP Edit & Camera Photo Upload) */}
      {section === "students" && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, scholar no, father, phone..."
              className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-xs"
            />
          </div>

          {stuToast && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {stuToast}
              </span>
              <button type="button" onClick={() => setStuToast(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {stuErr && !editingStudent && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
                {stuErr}
              </span>
              <button type="button" onClick={() => setStuErr(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {stuLoading && !stuData ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          ) : students.length === 0 ? (
            <div className="erp-card rounded-2xl py-10 text-center text-xs text-slate-500">
              No students found in your assigned classes.
            </div>
          ) : (
            students.map((s) => {
              const stuInit = (s.full_name || "S").slice(0, 1).toUpperCase();
              const isUploading = uploadingId === s.id;
              return (
                <div
                  key={s.id}
                  className="erp-card rounded-2xl p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-indigo-50 ring-1 ring-slate-200">
                        {s.photo_url ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={s.photo_url}
                            alt={s.full_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm font-bold text-indigo-700">
                            {stuInit}
                          </div>
                        )}
                        {isUploading && (
                          <div className="absolute inset-0 flex items-center justify-center bg-white/75">
                            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-bold text-slate-900">
                            {s.roll_no ? `#${s.roll_no} ` : ""}
                            {toTitleCase(s.full_name)}
                          </p>
                          {s.is_class_teacher && (
                            <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700">
                              My Class
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-slate-500">
                          {s.class_label} · {toTitleCase(s.father_name)}
                        </p>
                        {s.scholar_no && (
                          <p className="font-mono text-[10px] text-slate-400">
                            Sch: {s.scholar_no}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-1.5">
                      <a
                        href={`tel:+91${s.phone.replace(/[^\d]/g, "").slice(-10)}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-sky-600"
                      >
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                      <a
                        href={buildWhatsAppUrl(
                          s.phone,
                          `Namaste ${toTitleCase(s.father_name)} ji, message from ${toTitleCase(school.name)} regarding ${toTitleCase(s.full_name)}.`
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-300/80 bg-emerald-100 text-[#16A34A] transition hover:bg-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-[#25D366]"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* Class-Teacher Quick Actions: Camera Upload + Edit Profile */}
                  {s.is_class_teacher && (
                    <div className="flex items-center gap-2 border-t border-slate-100 pt-2">
                      <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 active:scale-[0.98]">
                        {isUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        <span>{s.photo_url ? "Update Photo" : "Capture Photo"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="sr-only"
                          disabled={isUploading}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handlePhotoUpload(s.id, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => openEditModal(s)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 active:scale-[0.98]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit MP Profile</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* PTM Requests */}
      {section === "ptm" && (
        <div className="space-y-3">
          {ptmToast && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              <span>{ptmToast}</span>
              <button type="button" onClick={() => setPtmToast(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {ptmErr && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {ptmErr}
            </div>
          )}
          {ptmLoading && !ptmData ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          ) : ptmRequests.length === 0 ? (
            <div className="erp-card rounded-2xl py-10 text-center text-xs text-slate-500">
              No incoming parent PTM requests for your class.
            </div>
          ) : (
            ptmRequests.map((req) => {
              const isBusy = ptmBusyId === req.id;
              const draft = ptmNotesDraft[req.id] ?? req.teacher_notes ?? "";
              return (
                <div
                  key={req.id}
                  className="erp-card space-y-2 rounded-2xl p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">
                        {toTitleCase(req.student_name)}{" "}
                        <span className="font-normal text-slate-500">
                          ({req.class_label})
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {formatShortDate(req.requested_date)} · {req.time_slot}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Parent: {toTitleCase(req.father_name)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                        req.status === "confirmed"
                          ? "bg-emerald-100 text-emerald-700"
                          : req.status === "completed"
                            ? "bg-indigo-100 text-indigo-700"
                            : req.status === "cancelled"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
                    {req.topic}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleUpdatePtm(req.id, { status: "confirmed" })
                      }
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        req.status === "confirmed"
                          ? "bg-emerald-600 text-white"
                          : "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleUpdatePtm(req.id, { status: "completed" })
                      }
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        req.status === "completed"
                          ? "bg-indigo-600 text-white"
                          : "border border-indigo-200 bg-indigo-50 text-indigo-700"
                      }`}
                    >
                      Complete
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleUpdatePtm(req.id, { status: "cancelled" })
                      }
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        req.status === "cancelled"
                          ? "bg-rose-600 text-white"
                          : "border border-rose-200 bg-rose-50 text-rose-700"
                      }`}
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={draft}
                      onChange={(e) =>
                        setPtmNotesDraft((d) => ({
                          ...d,
                          [req.id]: e.target.value,
                        }))
                      }
                      placeholder="Teacher notes..."
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px]"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleUpdatePtm(req.id, { teacher_notes: draft })
                      }
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Weekly Timetable */}
      {section === "timetable" && (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5, 6].map((day) => {
            const slots = timetable.filter((t) => t.day_of_week === day);
            if (slots.length === 0) return null;
            return (
              <div key={day} className="erp-card space-y-2 rounded-2xl p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#3B5BFD]">
                  {DAYS[day]}
                </p>
                {slots.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border-l-4 border-l-[#3B5BFD] bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {s.subject_name} · {s.class_label}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {s.period_name} ({formatTime12h(s.start_time)})
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          {timetable.length === 0 && (
            <div className="erp-card rounded-2xl py-10 text-center text-xs text-slate-500">
              No weekly timetable entries assigned yet.
            </div>
          )}
        </div>
      )}

      {/* Change Password */}
      {section === "password" && (
        <form
          onSubmit={changePassword}
          className="erp-card space-y-3 rounded-2xl p-4"
        >
          <p className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-[#3B5BFD]" />
            Change Password
          </p>
          <input
            type="password"
            required
            minLength={8}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="New password (min 8 chars)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs"
          />
          {pwErr && <p className="text-xs text-rose-600">{pwErr}</p>}
          {pwMsg && <p className="text-xs text-emerald-600">{pwMsg}</p>}
          <button
            type="submit"
            className="nz-accent-btn w-full rounded-xl py-2.5 text-xs font-bold"
          >
            Update Password
          </button>
        </form>
      )}

      {/* Class-Teacher Mobile Bottom Sheet Editor */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">
                  {toTitleCase(editingStudent.full_name)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {editingStudent.class_label} · {editingStudent.admission_no}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              id="ct-student-edit-form"
              onSubmit={handleSaveStudent}
              className="flex-1 space-y-3 overflow-y-auto p-5 text-xs"
            >
              {stuErr && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{stuErr}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Scholar No
                  </label>
                  <input
                    value={editForm.scholar_no}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, scholar_no: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Blood Group
                  </label>
                  <select
                    value={editForm.blood_group}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, blood_group: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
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
                  <label className="mb-1 block font-semibold text-slate-600">
                    APAAR ID
                  </label>
                  <input
                    value={editForm.apaar_id}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, apaar_id: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    PEN No
                  </label>
                  <input
                    value={editForm.pen_no}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, pen_no: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Samagra ID
                  </label>
                  <input
                    value={editForm.samagra_id}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, samagra_id: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Family Samagra
                  </label>
                  <input
                    value={editForm.family_samagra_id}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        family_samagra_id: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Aadhaar No (12 digits)
                  </label>
                  <input
                    value={editForm.aadhaar_no}
                    maxLength={14}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, aadhaar_no: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Name As Per Aadhaar
                  </label>
                  <input
                    value={editForm.name_as_per_aadhaar}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        name_as_per_aadhaar: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Caste
                  </label>
                  <input
                    value={editForm.caste}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, caste: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Religion
                  </label>
                  <select
                    value={editForm.religion}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, religion: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="">Select</option>
                    {STUDENT_RELIGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block font-semibold text-slate-600">
                    Bank Account Holder
                  </label>
                  <input
                    value={editForm.bank_account_holder}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        bank_account_holder: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Bank Account No
                  </label>
                  <input
                    value={editForm.bank_account_no}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        bank_account_no: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Bank IFSC
                  </label>
                  <input
                    value={editForm.bank_ifsc}
                    maxLength={11}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        bank_ifsc: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono uppercase"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block font-semibold text-slate-600">
                    Bank Name
                  </label>
                  <input
                    value={editForm.bank_name}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, bank_name: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block font-semibold text-slate-600">
                    Address
                  </label>
                  <input
                    value={editForm.address}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, address: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
            </form>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                disabled={isSavingStu}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="ct-student-edit-form"
                disabled={isSavingStu}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {isSavingStu ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Save Details</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
