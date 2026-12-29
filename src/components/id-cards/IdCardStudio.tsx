"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Palette,
  Printer,
  RotateCcw,
  Save,
  Search,
  Upload,
  Users,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  InlineErrorState,
  TableSkeletonRows,
} from "@/components/ui/AsyncStates";
import type { IdCardBatchResponse } from "@/lib/id-cards/batch";
import {
  DEFAULT_ID_CARD_CONFIG,
  type IdCardConfig,
  type IdCardFontFamily,
  type IdCardPerson,
} from "@/types/sprint4b";
import { IdCardRenderer } from "./IdCardRenderer";
import { compressImageFile } from "@/lib/utils/compress-image";

type StudioTab = "students" | "teachers" | "template";

const BLOOD_GROUPS = ["", "A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
const FONT_OPTIONS: IdCardFontFamily[] = [
  "Inter",
  "Plus Jakarta Sans",
  "Roboto",
  "Poppins",
];

export function IdCardStudio() {
  const router = useRouter();
  const { school, activeSession, activeSessionId, profile } =
    useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const [activeTab, setActiveTab] = useState<StudioTab>("students");
  const [config, setConfig] = useState<IdCardConfig>(() => ({
    ...DEFAULT_ID_CARD_CONFIG,
    schoolName: school.name,
    academicSession: activeSession?.name ?? "2026-2027",
    logoUrl: school.logo_url ?? "",
    address: school.address ?? "",
    phone: school.phone ?? "",
  }));
  const [schoolCode, setSchoolCode] = useState(school.school_code);

  const [students, setStudents] = useState<IdCardPerson[]>([]);
  const [classes, setClasses] = useState<
    { id: string; name: string; section: string }[]
  >([]);
  const [teachers, setTeachers] = useState<IdCardPerson[]>([]);
  const [classFilter, setClassFilter] = useState("all");
  const [studentSearch, setStudentSearch] = useState("");
  const [teacherSearch, setTeacherSearch] = useState("");

  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(
    new Set()
  );
  const [selectedTeachers, setSelectedTeachers] = useState<Set<string>>(
    new Set()
  );

  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadedStudents, setHasLoadedStudents] = useState(false);
  const [hasLoadedTeachers, setHasLoadedTeachers] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{
    loaded: number;
    total: number | null;
  } | null>(null);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [peopleError, setPeopleError] = useState<{
    type: "student" | "teacher";
    message: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/school/id-cards/config", {
        cache: "no-store",
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(errJson.error || "Failed to load ID card template config.");
        return;
      }
      const data = (await res.json()) as {
        config?: IdCardConfig;
        schoolCode?: string;
      };
      if (data.config) setConfig(data.config);
      if (data.schoolCode) setSchoolCode(data.schoolCode);
    } catch {
      setError("Network error while loading ID card template config.");
    }
  }, []);

  const loadPeople = useCallback(
    async (type: "student" | "teacher") => {
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;

      setIsLoading(true);
      setPeopleError(null);
      setLoadProgress({ loaded: 0, total: null });
      try {
        const q =
          type === "student" ? studentSearch.trim() : teacherSearch.trim();
        const collected: IdCardPerson[] = [];
        const seenIds = new Set<string>();
        let loadedClasses: { id: string; name: string; section: string }[] = [];
        let offset = 0;
        let expectedTotal: number | null = null;

        while (true) {
          if (controller.signal.aborted) return;
          const res = await fetch("/api/school/id-cards/people/batch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            signal: controller.signal,
            body: JSON.stringify({
              type,
              sessionId:
                type === "student" ? activeSessionId || undefined : undefined,
              classId:
                type === "student" && classFilter !== "all"
                  ? classFilter
                  : undefined,
              search: q || undefined,
              offset,
              limit: 100,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as Partial<
            IdCardBatchResponse & { error?: string }
          >;
          if (!res.ok || !Array.isArray(data.people)) {
            setPeopleError({
              type,
              message: data.error || "Failed to load people.",
            });
            return;
          }

          if (data.classes && data.classes.length > 0) {
            loadedClasses = data.classes;
          }
          if (typeof data.total === "number") {
            expectedTotal = data.total;
          }
          for (const person of data.people) {
            if (seenIds.has(person.id)) continue;
            seenIds.add(person.id);
            collected.push(person);
          }

          setLoadProgress({
            loaded: collected.length,
            total: expectedTotal,
          });

          offset += data.people.length;
          if (!data.hasMore || data.people.length === 0) break;
        }

        if (controller.signal.aborted) return;
        if (type === "student") {
          setStudents(collected);
          if (loadedClasses.length > 0) setClasses(loadedClasses);
          setSelectedStudents(new Set(collected.map((p) => p.id)));
          setHasLoadedStudents(true);
        } else {
          setTeachers(collected);
          setSelectedTeachers(new Set(collected.map((p) => p.id)));
          setHasLoadedTeachers(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPeopleError({
          type,
          message:
            err instanceof Error
              ? err.message
              : "Network error loading people.",
        });
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setLoadProgress(null);
        }
      }
    },
    [activeSessionId, classFilter, studentSearch, teacherSearch]
  );

  useEffect(() => {
    void loadConfig();
    return () => {
      loadAbortRef.current?.abort();
    };
  }, [loadConfig]);

  useEffect(() => {
    if (activeTab === "students") {
      const t = window.setTimeout(() => void loadPeople("student"), 200);
      return () => window.clearTimeout(t);
    }
    if (activeTab === "teachers") {
      const t = window.setTimeout(() => void loadPeople("teacher"), 200);
      return () => window.clearTimeout(t);
    }
  }, [activeTab, loadPeople]);

  async function handleUploadPhoto(
    file: File,
    targetType: "student" | "teacher" | "logo" | "bg",
    targetId = ""
  ) {
    setError(null);
    setNotice(null);
    setUploadingId(targetId || targetType);
    try {
      const compressed = await compressImageFile(
        file,
        targetType === "logo" || targetType === "bg" ? "branding" : "photo"
      );
      const form = new FormData();
      form.append("file", compressed);
      form.append("targetType", targetType);
      form.append("targetId", targetId);

      const res = await fetch("/api/school/id-cards/photo", {
        method: "POST",
        body: form,
      });
      const json = (await res.json().catch(() => ({}))) as {
        photoUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.photoUrl) {
        setError(json.error || "Photo upload failed.");
        return;
      }

      if (targetType === "logo") {
        setConfig((c) => ({ ...c, logoUrl: json.photoUrl! }));
        setNotice("School logo uploaded! Click Save Template to persist.");
      } else if (targetType === "bg") {
        setConfig((c) => ({ ...c, bgImageUrl: json.photoUrl! }));
        setNotice("Card background uploaded! Click Save Template to persist.");
      } else if (targetType === "student") {
        setStudents((prev) =>
          prev.map((p) =>
            p.id === targetId ? { ...p, photoUrl: json.photoUrl! } : p
          )
        );
        setNotice("Student photo updated.");
      } else {
        setTeachers((prev) =>
          prev.map((p) =>
            p.id === targetId ? { ...p, photoUrl: json.photoUrl! } : p
          )
        );
        setNotice("Staff photo updated.");
      }
    } finally {
      setUploadingId(null);
    }
  }

  async function handleQuickFieldUpdate(
    type: "student" | "teacher",
    id: string,
    patch: { blood_group?: string; address?: string }
  ) {
    setError(null);
    const res = await fetch("/api/school/id-cards/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, id, ...patch }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error || "Failed to update field.");
      return;
    }
    if (type === "student") {
      setStudents((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(patch.blood_group !== undefined
                  ? { bloodGroup: patch.blood_group || null }
                  : {}),
              }
            : p
        )
      );
    } else {
      setTeachers((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(patch.blood_group !== undefined
                  ? { bloodGroup: patch.blood_group || null }
                  : {}),
                ...(patch.address !== undefined
                  ? { address: patch.address || null }
                  : {}),
              }
            : p
        )
      );
    }
  }

  async function handleSaveTemplate() {
    if (!isAdmin) return;
    setIsSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/school/id-cards/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, tagline: config.schoolTagline }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save ID card template.");
        return;
      }
      setNotice("ID Card template saved successfully.");
    } finally {
      setIsSavingConfig(false);
    }
  }

  function pruneStalePrintJobs() {
    if (typeof window === "undefined") return;
    try {
      const cutoff = Date.now() - 60 * 60 * 1000;
      const toRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const key = window.sessionStorage.key(i);
        if (!key || !key.startsWith("id_print_job_")) continue;
        const ts = Number(key.slice("id_print_job_".length));
        if (!Number.isFinite(ts) || ts < cutoff) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
  }

  function handleNavigateToPrint(type: "student" | "teacher") {
    const selectedSet = type === "student" ? selectedStudents : selectedTeachers;
    const loadedList = type === "student" ? students : teachers;
    const searchQuery =
      type === "student" ? studentSearch.trim() : teacherSearch.trim();

    if (selectedSet.size === 0) return;

    const qs = new URLSearchParams({ type });
    if (type === "student" && activeSessionId) {
      qs.set("sessionId", activeSessionId);
    }

    const isFullUnsearchedSelection =
      loadedList.length > 0 &&
      selectedSet.size === loadedList.length &&
      searchQuery === "";

    if (isFullUnsearchedSelection) {
      if (type === "student" && classFilter !== "all") {
        qs.set("classId", classFilter);
      } else {
        qs.set("scope", "all");
      }
      router.push(`/dashboard/id-cards/print?${qs.toString()}`);
      return;
    }

    // Custom manual selection: persist IDs in sessionStorage, pass only a short jobKey.
    pruneStalePrintJobs();
    const jobKey = `id_print_job_${Date.now()}`;
    try {
      window.sessionStorage.setItem(
        jobKey,
        JSON.stringify(Array.from(selectedSet))
      );
    } catch {
      setError(
        "Unable to save the custom ID selection in browser session storage. Try selecting All or filtering by Class."
      );
      return;
    }
    qs.set("jobKey", jobKey);
    router.push(`/dashboard/id-cards/print?${qs.toString()}`);
  }

  function handleResetDefault() {
    setConfig({
      ...DEFAULT_ID_CARD_CONFIG,
      schoolName: school.name,
      academicSession: activeSession?.name ?? "2026-2027",
      logoUrl: school.logo_url ?? "",
      address: school.address ?? "",
      phone: school.phone ?? "",
    });
    setNotice("Template reset to default preview. Click Save Template to apply.");
  }

  const previewSample: IdCardPerson = useMemo(() => {
    if (students.length > 0) return students[0];
    return {
      id: "sample",
      type: "student",
      code: "ADM-2026-0001",
      scholarNo: "1042",
      name: "Aarav Sharma",
      subtitle: "10TH - A",
      fatherName: "Rajesh Sharma",
      dob: "2010-08-15",
      phone: "9876543210",
      bloodGroup: "O+",
      address: "14, Civil Lines, Bhopal, MP",
      photoUrl: null,
    };
  }, [students]);

  const colorFields: { key: keyof IdCardConfig; label: string }[] = [
    { key: "headerBg", label: "Header Background" },
    { key: "headerText", label: "Header Text" },
    { key: "nameBg", label: "Name Highlight Bg" },
    { key: "nameText", label: "Name Text" },
    { key: "footerBg", label: "Footer Background" },
    { key: "borderColor", label: "Border Color" },
  ];

  const toggleFields: { key: keyof IdCardConfig; label: string }[] = [
    { key: "showIcons", label: "Column Icons" },
    { key: "showFatherName", label: "Father Name" },
    { key: "showDob", label: "Date of Birth" },
    { key: "showPhone", label: "Mobile No" },
    { key: "showAdmissionNo", label: "Admission / Emp No" },
    { key: "showScholarNo", label: "Scholar No" },
    { key: "showBloodGroup", label: "Blood Group" },
    { key: "showAddress", label: "Address" },
    { key: "showQr", label: "QR Verification" },
    { key: "showWatermark", label: "Watermark Logo" },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            WYSIWYG ID Card Studio
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Upload photos, customize colors &amp; QR layout live, and print
            cut-ready A4 sheets with exact print styling.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { key: "students" as const, label: "Students ID Cards", icon: GraduationCap },
          { key: "teachers" as const, label: "Teachers ID Cards", icon: Users },
          { key: "template" as const, label: "Template & Theme Settings", icon: Palette },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                active
                  ? "bg-[#0B1120] text-white shadow-sm"
                  : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1: STUDENTS ID CARDS */}
      {activeTab === "students" && (
        <div className="space-y-4">
          <div className="erp-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search name, adm no..."
                  className="w-52 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - {c.section}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={!hasLoadedStudents || selectedStudents.size === 0}
              onClick={() => handleNavigateToPrint("student")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {!hasLoadedStudents && isLoading
                  ? "Print Selected ID Cards (…)"
                  : `Print Selected ID Cards (${selectedStudents.size.toLocaleString("en-IN")})`}
              </span>
            </button>
          </div>

          {peopleError?.type === "student" && (
            <InlineErrorState
              message={peopleError.message}
              onRetry={() => void loadPeople("student")}
              retrying={isLoading}
            />
          )}

          {isLoading && loadProgress && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 tabular-nums">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
              <span>
                {loadProgress.total !== null
                  ? `Loaded ${loadProgress.loaded.toLocaleString("en-IN")} / ${loadProgress.total.toLocaleString("en-IN")} students`
                  : `Loading students... (${loadProgress.loaded.toLocaleString("en-IN")} loaded)`}
              </span>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="erp-card overflow-hidden rounded-2xl lg:col-span-8">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          disabled={!hasLoadedStudents || students.length === 0}
                          checked={
                            students.length > 0 &&
                            selectedStudents.size === students.length
                          }
                          onChange={(e) =>
                            setSelectedStudents(
                              e.target.checked
                                ? new Set(students.map((s) => s.id))
                                : new Set()
                            )
                          }
                          className="h-4 w-4 rounded"
                        />
                      </th>
                      <th className="px-3 py-3">Photo</th>
                      <th className="px-3 py-3">Student</th>
                      <th className="px-3 py-3">Class</th>
                      <th className="px-3 py-3">Blood Group</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {!hasLoadedStudents && isLoading ? (
                      <TableSkeletonRows rows={8} cols={5} />
                    ) : !hasLoadedStudents && peopleError?.type === "student" ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-xs text-slate-500">
                          Unable to load students. Use Retry above to try again.
                        </td>
                      </tr>
                    ) : hasLoadedStudents && !isLoading && peopleError?.type !== "student" && students.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-16 text-center text-xs text-slate-500">
                          No active students found.
                        </td>
                      </tr>
                    ) : (
                      students.map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={selectedStudents.has(st.id)}
                              onChange={(e) =>
                                setSelectedStudents((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(st.id);
                                  else next.delete(st.id);
                                  return next;
                                })
                              }
                              className="h-4 w-4 rounded"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <label className="group relative inline-flex h-10 w-10 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                              {st.photoUrl ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={st.photoUrl}
                                  alt={st.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Camera className="h-4 w-4 text-slate-400" />
                              )}
                              {isAdmin && (
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  className="sr-only"
                                  disabled={uploadingId === st.id}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      void handleUploadPhoto(
                                        file,
                                        "student",
                                        st.id
                                      );
                                    }
                                    e.target.value = "";
                                  }}
                                />
                              )}
                              {uploadingId === st.id && (
                                <span className="absolute inset-0 flex items-center justify-center bg-white/75">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                                </span>
                              )}
                            </label>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-slate-900">
                              {st.name}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {st.code} · {st.phone}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-700">
                            {st.subtitle}
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              disabled={!isAdmin}
                              value={st.bloodGroup ?? ""}
                              onChange={(e) =>
                                void handleQuickFieldUpdate("student", st.id, {
                                  blood_group: e.target.value,
                                })
                              }
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-rose-700 disabled:opacity-60"
                            >
                              {BLOOD_GROUPS.map((bg) => (
                                <option key={bg || "none"} value={bg}>
                                  {bg || "—"}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="erp-card sticky top-20 space-y-3 rounded-2xl p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Live Card Preview
                </p>
                <div className="mx-auto max-w-[330px]">
                  <IdCardRenderer
                    config={config}
                    person={previewSample}
                    schoolCode={schoolCode}
                  />
                </div>
                <p className="text-center text-[11px] text-slate-400">
                  Click any student photo thumbnail to upload passport photo
                  (PNG/JPG/WEBP, max 2 MB).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TEACHERS ID CARDS */}
      {activeTab === "teachers" && (
        <div className="space-y-4">
          <div className="erp-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="Search teacher, emp code..."
                className="w-60 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={!hasLoadedTeachers || selectedTeachers.size === 0}
              onClick={() => handleNavigateToPrint("teacher")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {!hasLoadedTeachers && isLoading
                  ? "Print Selected Staff ID Cards (…)"
                  : `Print Selected Staff ID Cards (${selectedTeachers.size.toLocaleString("en-IN")})`}
              </span>
            </button>
          </div>

          {peopleError?.type === "teacher" && (
            <InlineErrorState
              message={peopleError.message}
              onRetry={() => void loadPeople("teacher")}
              retrying={isLoading}
            />
          )}

          {isLoading && loadProgress && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 tabular-nums">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
              <span>
                {loadProgress.total !== null
                  ? `Loaded ${loadProgress.loaded.toLocaleString("en-IN")} / ${loadProgress.total.toLocaleString("en-IN")} staff`
                  : `Loading staff... (${loadProgress.loaded.toLocaleString("en-IN")} loaded)`}
              </span>
            </div>
          )}

          <div className="erp-card overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="w-10 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        disabled={!hasLoadedTeachers || teachers.length === 0}
                        checked={
                          teachers.length > 0 &&
                          selectedTeachers.size === teachers.length
                        }
                        onChange={(e) =>
                          setSelectedTeachers(
                            e.target.checked
                              ? new Set(teachers.map((t) => t.id))
                              : new Set()
                          )
                        }
                        className="h-4 w-4 rounded"
                      />
                    </th>
                    <th className="px-3 py-3">Photo</th>
                    <th className="px-3 py-3">Staff Member</th>
                    <th className="px-3 py-3">Blood Group</th>
                    <th className="px-3 py-3">Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {!hasLoadedTeachers && isLoading ? (
                    <TableSkeletonRows rows={6} cols={5} />
                  ) : !hasLoadedTeachers && peopleError?.type === "teacher" ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-xs text-slate-500">
                        Unable to load staff. Use Retry above to try again.
                      </td>
                    </tr>
                  ) : hasLoadedTeachers && !isLoading && peopleError?.type !== "teacher" && teachers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-16 text-center text-xs text-slate-500">
                        No active teachers found.
                      </td>
                    </tr>
                  ) : (
                    teachers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={selectedTeachers.has(t.id)}
                            onChange={(e) =>
                              setSelectedTeachers((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(t.id);
                                else next.delete(t.id);
                                return next;
                              })
                            }
                            className="h-4 w-4 rounded"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <label className="relative inline-flex h-10 w-10 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                            {t.photoUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={t.photoUrl}
                                alt={t.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Camera className="h-4 w-4 text-slate-400" />
                            )}
                            {isAdmin && (
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="sr-only"
                                disabled={uploadingId === t.id}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    void handleUploadPhoto(file, "teacher", t.id);
                                  }
                                  e.target.value = "";
                                }}
                              />
                            )}
                            {uploadingId === t.id && (
                              <span className="absolute inset-0 flex items-center justify-center bg-white/75">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                              </span>
                            )}
                          </label>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">
                            {t.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            <span className="font-mono">{t.code}</span> ·{" "}
                            {t.subtitle}
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          <select
                            disabled={!isAdmin}
                            value={t.bloodGroup ?? ""}
                            onChange={(e) =>
                              void handleQuickFieldUpdate("teacher", t.id, {
                                blood_group: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-rose-700 disabled:opacity-60"
                          >
                            {BLOOD_GROUPS.map((bg) => (
                              <option key={bg || "none"} value={bg}>
                                {bg || "—"}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="text"
                            disabled={!isAdmin}
                            defaultValue={t.address ?? ""}
                            onBlur={(e) =>
                              void handleQuickFieldUpdate("teacher", t.id, {
                                address: e.target.value,
                              })
                            }
                            placeholder="Short address..."
                            className="w-56 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-60"
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TEMPLATE & THEME SETTINGS (SPLIT-SCREEN) */}
      {activeTab === "template" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {/* Spacing & Dimensions */}
            <div className="erp-card space-y-4 rounded-2xl p-5">
              <h2 className="text-sm font-bold text-slate-900">
                Spacing &amp; Dimensions
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Row Line Spacing / Gap</span>
                    <span className="font-mono tabular-nums text-indigo-600">
                      {config.rowGap}px
                    </span>
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={12}
                    value={config.rowGap}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, rowGap: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>ID Card Height</span>
                    <span className="font-mono tabular-nums text-indigo-600">
                      {config.cardHeight}px
                    </span>
                  </label>
                  <input
                    type="range"
                    min={150}
                    max={230}
                    value={config.cardHeight}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        cardHeight: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Cards Per A4 Page
                  </label>
                  <select
                    value={config.cardsPerPage}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        cardsPerPage: Number(e.target.value) as 6 | 8 | 10,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
                  >
                    <option value={6}>6 Cards (2×3 Large)</option>
                    <option value={8}>8 Cards (2×4 Standard)</option>
                    <option value={10}>10 Cards (2×5 Compact)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Card Font Family
                  </label>
                  <select
                    value={config.fontFamily}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        fontFamily: e.target.value as IdCardFontFamily,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Watermark Opacity</span>
                    <span className="font-mono tabular-nums text-indigo-600">
                      {Math.round((config.watermarkOpacity ?? 0.12) * 100)}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0.05}
                    max={0.4}
                    step={0.01}
                    value={config.watermarkOpacity ?? 0.12}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        watermarkOpacity: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Header Font Size</span>
                    <span className="font-mono tabular-nums text-indigo-600">
                      {config.headerFontSize ?? 11}px
                    </span>
                  </label>
                  <input
                    type="range"
                    min={9}
                    max={16}
                    step={0.5}
                    value={config.headerFontSize ?? 11}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        headerFontSize: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Name Font Size</span>
                    <span className="font-mono tabular-nums text-indigo-600">
                      {config.nameFontSize ?? 11}px
                    </span>
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={18}
                    step={0.5}
                    value={config.nameFontSize ?? 11}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        nameFontSize: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Body Font Size</span>
                    <span className="font-mono tabular-nums text-indigo-600">
                      {config.bodyFontSize ?? 8.5}px
                    </span>
                  </label>
                  <input
                    type="range"
                    min={7}
                    max={12}
                    step={0.5}
                    value={config.bodyFontSize ?? 8.5}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        bodyFontSize: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>
            </div>

            {/* Branding Details */}
            <div className="erp-card space-y-3 rounded-2xl p-5">
              <h2 className="text-sm font-bold text-slate-900">
                Branding Details
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    School Name
                  </label>
                  <input
                    type="text"
                    value={config.schoolName}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, schoolName: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    School Tagline
                  </label>
                  <input
                    type="text"
                    value={config.schoolTagline}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, schoolTagline: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Academic Session Label
                  </label>
                  <input
                    type="text"
                    value={config.academicSession}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        academicSession: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={config.phone}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, phone: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    School Address
                  </label>
                  <input
                    type="text"
                    value={config.address}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, address: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    School Logo URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={config.logoUrl}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, logoUrl: e.target.value }))
                      }
                      placeholder="https://..."
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    {isAdmin && (
                      <>
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadPhoto(f, "logo");
                            e.target.value = "";
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => logoInputRef.current?.click()}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Upload
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Card Background Image URL (Optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={config.bgImageUrl ?? ""}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, bgImageUrl: e.target.value }))
                      }
                      placeholder="https://... (subtle texture or custom card template)"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    {config.bgImageUrl && (
                      <button
                        type="button"
                        onClick={() => setConfig((c) => ({ ...c, bgImageUrl: "" }))}
                        className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Clear
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <input
                          ref={bgInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadPhoto(f, "bg");
                            e.target.value = "";
                          }}
                        />
                        <button
                          type="button"
                          disabled={uploadingId === "bg"}
                          onClick={() => bgInputRef.current?.click()}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                        >
                          {uploadingId === "bg" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          Upload BG
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Color Pickers */}
            <div className="erp-card space-y-3 rounded-2xl p-5">
              <h2 className="text-sm font-bold text-slate-900">Theme Colors</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {colorFields.map(({ key, label }) => (
                  <div key={key}>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {label}
                    </label>
                    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
                      <input
                        type="color"
                        value={String(config[key])}
                        onChange={(e) =>
                          setConfig((c) => ({ ...c, [key]: e.target.value }))
                        }
                        className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent"
                      />
                      <input
                        type="text"
                        value={String(config[key])}
                        onChange={(e) =>
                          setConfig((c) => ({ ...c, [key]: e.target.value }))
                        }
                        className="flex-1 bg-transparent font-mono text-xs font-semibold text-slate-800 focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Visible Columns & Icons */}
            <div className="erp-card space-y-3 rounded-2xl p-5">
              <h2 className="text-sm font-bold text-slate-900">
                Visible Fields &amp; Icons
              </h2>
              <div className="grid gap-2 sm:grid-cols-3">
                {toggleFields.map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(config[key])}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, [key]: e.target.checked }))
                      }
                      className="h-4 w-4 rounded accent-indigo-600"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSavingConfig}
                  onClick={() => void handleSaveTemplate()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1120] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSavingConfig ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>Save Template</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Reset Default</span>
                </button>
              </div>
            )}
          </div>

          {/* Sticky Live Preview Panel */}
          <div className="lg:col-span-5">
            <div className="erp-card sticky top-20 space-y-4 rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Live Card Preview
                </h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                  {config.cardsPerPage} cards / A4
                </span>
              </div>

              <div className="rounded-xl bg-slate-100/90 p-5">
                <div className="mx-auto max-w-[340px]">
                  <IdCardRenderer
                    config={config}
                    person={previewSample}
                    schoolCode={schoolCode}
                  />
                </div>
              </div>

              <p className="text-center text-xs text-slate-500">
                Every slider, color picker, and toggle updates this preview
                instantly. Printed sheets match 1:1.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
