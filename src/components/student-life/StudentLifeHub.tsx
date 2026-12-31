"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  InlineErrorState,
  SkeletonBar,
  TableSkeletonRows,
} from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";
import { toTitleCase } from "@/lib/format/text";
import { buildWhatsAppUrl } from "@/types/sprint4c";
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_LEVELS,
  CONDUCT_RATINGS,
  DISCIPLINE_CATEGORIES,
  type ConductRecordItem,
  type DisciplineRecordItem,
  type StudentActivityItem,
} from "@/types/sprint4d";

interface ClassOption {
  id: string;
  name: string;
  section: string;
}

interface StudentHit {
  id: string;
  full_name: string;
  admission_no: string;
  father_name: string;
  phone: string;
  class_name: string | null;
  class_section: string | null;
}

const SEVERITY_STYLE: Record<string, string> = {
  severe: "bg-rose-50 text-rose-700 border-rose-200",
  moderate: "bg-amber-50 text-amber-700 border-amber-200",
  minor: "bg-slate-100 text-slate-600 border-slate-200",
};

const RATING_STYLE: Record<string, string> = {
  Excellent: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Good: "bg-sky-50 text-sky-700 border-sky-200",
  Satisfactory: "bg-amber-50 text-amber-700 border-amber-200",
  "Needs Improvement": "bg-rose-50 text-rose-700 border-rose-200",
};

export function StudentLifeHub() {
  const { activeSessionId, profile, school } = useSchoolContext();
  const canEdit =
    profile.role === "school_admin" || profile.role === "teacher";
  const isAdmin = profile.role === "school_admin";

  const [tab, setTab] = useState<"discipline" | "conduct" | "activities">(
    "discipline"
  );
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [loadedTabs, setLoadedTabs] = useState<Record<string, boolean>>({});
  const [tabErrors, setTabErrors] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Discipline state
  const [discipline, setDiscipline] = useState<DisciplineRecordItem[]>([]);
  const [discKpis, setDiscKpis] = useState({ open: 0, severe: 0, resolved: 0 });
  const [discClass, setDiscClass] = useState("");
  const [discSeverity, setDiscSeverity] = useState("all");
  const [discStatus, setDiscStatus] = useState("all");
  const [discLoading, setDiscLoading] = useState(true);

  // Conduct state
  const [conduct, setConduct] = useState<ConductRecordItem[]>([]);
  const [condClass, setCondClass] = useState("");
  const [condTerm, setCondTerm] = useState("all");
  const [condRating, setCondRating] = useState("all");
  const [condLoading, setCondLoading] = useState(false);

  // Activities state
  const [activities, setActivities] = useState<StudentActivityItem[]>([]);
  const [actCategory, setActCategory] = useState("all");
  const [actLevel, setActLevel] = useState("all");
  const [actLoading, setActLoading] = useState(false);

  // Shared modal & student search
  const [modalMode, setModalMode] = useState<
    null | "discipline" | "conduct" | "activity"
  >(null);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentHits, setStudentHits] = useState<StudentHit[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<StudentHit | null>(
    null
  );
  const [isSaving, setIsSaving] = useState(false);

  const [discForm, setDiscForm] = useState({
    incident_date: getTodayIstString(),
    category: "behavior",
    severity: "minor",
    title: "",
    description: "",
    action_taken: "",
  });
  const [condForm, setCondForm] = useState({
    record_date: getTodayIstString(),
    term: "Term 1",
    rating: "Good",
    punctuality: "Regular",
    behavior_note: "",
    strengths: "",
  });
  const [actForm, setActForm] = useState({
    activity_name: "",
    category: "sports",
    activity_date: getTodayIstString(),
    level: "School",
    achievement: "",
    remarks: "",
  });

  const loadDiscipline = useCallback(async () => {
    setDiscLoading(true);
    setError(null);
    setTabErrors((prev) => ({ ...prev, discipline: null }));
    try {
      const p = new URLSearchParams();
      if (activeSessionId) p.set("sessionId", activeSessionId);
      if (discClass) p.set("classId", discClass);
      if (discSeverity !== "all") p.set("severity", discSeverity);
      if (discStatus !== "all") p.set("status", discStatus);
      const res = await fetch(`/api/school/student-life/discipline?${p}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        records?: DisciplineRecordItem[];
        kpis?: { open: number; severe: number; resolved: number };
        classes?: ClassOption[];
        error?: string;
      };
      if (!res.ok || !json.records) {
        setTabErrors((prev) => ({
          ...prev,
          discipline: json.error || "Failed to load discipline records.",
        }));
        return;
      }
      setDiscipline(json.records);
      if (json.kpis) setDiscKpis(json.kpis);
      if (json.classes) setClasses(json.classes);
      setLoadedTabs((t) => ({ ...t, discipline: true }));
    } catch (err) {
      setTabErrors((prev) => ({
        ...prev,
        discipline:
          err instanceof Error
            ? err.message
            : "Network error loading discipline records.",
      }));
    } finally {
      setDiscLoading(false);
    }
  }, [activeSessionId, discClass, discSeverity, discStatus]);

  const loadConduct = useCallback(async () => {
    setCondLoading(true);
    setError(null);
    setTabErrors((prev) => ({ ...prev, conduct: null }));
    try {
      const p = new URLSearchParams();
      if (activeSessionId) p.set("sessionId", activeSessionId);
      if (condClass) p.set("classId", condClass);
      if (condTerm !== "all") p.set("term", condTerm);
      if (condRating !== "all") p.set("rating", condRating);
      const res = await fetch(`/api/school/student-life/conduct?${p}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        records?: ConductRecordItem[];
        classes?: ClassOption[];
        error?: string;
      };
      if (!res.ok || !json.records) {
        setTabErrors((prev) => ({
          ...prev,
          conduct: json.error || "Failed to load conduct records.",
        }));
        return;
      }
      setConduct(json.records);
      if (json.classes && json.classes.length > 0) setClasses(json.classes);
      setLoadedTabs((t) => ({ ...t, conduct: true }));
    } catch (err) {
      setTabErrors((prev) => ({
        ...prev,
        conduct:
          err instanceof Error
            ? err.message
            : "Network error loading conduct records.",
      }));
    } finally {
      setCondLoading(false);
    }
  }, [activeSessionId, condClass, condTerm, condRating]);

  const loadActivities = useCallback(async () => {
    setActLoading(true);
    setError(null);
    setTabErrors((prev) => ({ ...prev, activities: null }));
    try {
      const p = new URLSearchParams();
      if (activeSessionId) p.set("sessionId", activeSessionId);
      if (actCategory !== "all") p.set("category", actCategory);
      if (actLevel !== "all") p.set("level", actLevel);
      const res = await fetch(`/api/school/student-life/activities?${p}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        activities?: StudentActivityItem[];
        error?: string;
      };
      if (!res.ok || !json.activities) {
        setTabErrors((prev) => ({
          ...prev,
          activities: json.error || "Failed to load activities.",
        }));
        return;
      }
      setActivities(json.activities);
      setLoadedTabs((t) => ({ ...t, activities: true }));
    } catch (err) {
      setTabErrors((prev) => ({
        ...prev,
        activities:
          err instanceof Error
            ? err.message
            : "Network error loading activities.",
      }));
    } finally {
      setActLoading(false);
    }
  }, [activeSessionId, actCategory, actLevel]);

  // Lazy load active tab
  useEffect(() => {
    if (tab === "discipline") void loadDiscipline();
    else if (tab === "conduct" && !loadedTabs.conduct) void loadConduct();
    else if (tab === "activities" && !loadedTabs.activities)
      void loadActivities();
  }, [tab, loadedTabs.conduct, loadedTabs.activities, loadDiscipline, loadConduct, loadActivities]);

  // Refetch conduct when its filters change (only if already visited)
  useEffect(() => {
    if (loadedTabs.conduct && tab === "conduct") void loadConduct();
  }, [condClass, condTerm, condRating]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (loadedTabs.activities && tab === "activities") void loadActivities();
  }, [actCategory, actLevel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Student search for modals
  useEffect(() => {
    if (!modalMode) return;
    const q = studentQuery.trim();
    if (q.length < 2) {
      setStudentHits([]);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const res = await fetch(
        `/api/school/students?search=${encodeURIComponent(q)}&status=active&pageSize=8`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => ({}))) as {
        students?: StudentHit[];
      };
      if (!cancelled && res.ok) setStudentHits(json.students ?? []);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [modalMode, studentQuery]);

  function openModal(mode: "discipline" | "conduct" | "activity") {
    setSelectedStudent(null);
    setStudentQuery("");
    setStudentHits([]);
    setModalMode(mode);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent || !modalMode) return;
    setIsSaving(true);
    setError(null);
    setNoticeMsg(null);
    try {
      const url =
        modalMode === "discipline"
          ? "/api/school/student-life/discipline"
          : modalMode === "conduct"
          ? "/api/school/student-life/conduct"
          : "/api/school/student-life/activities";
      const payload =
        modalMode === "discipline"
          ? {
              ...discForm,
              student_id: selectedStudent.id,
              academic_session_id: activeSessionId,
            }
          : modalMode === "conduct"
          ? {
              ...condForm,
              student_id: selectedStudent.id,
              academic_session_id: activeSessionId,
            }
          : {
              ...actForm,
              student_id: selectedStudent.id,
              academic_session_id: activeSessionId,
            };

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save record.");
        return;
      }
      setNoticeMsg("Record saved successfully.");
      setModalMode(null);
      if (modalMode === "discipline") await loadDiscipline();
      else if (modalMode === "conduct") await loadConduct();
      else await loadActivities();
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleDisciplineResolve(item: DisciplineRecordItem) {
    const nextStatus = item.status === "resolved" ? "open" : "resolved";
    const res = await fetch(`/api/school/student-life/discipline/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) await loadDiscipline();
  }

  async function handleNotifyParent(item: DisciplineRecordItem) {
    const msg = `Namaste ${toTitleCase(item.father_name)} ji,\nThis is an important communication from ${toTitleCase(school.name)} regarding ${toTitleCase(item.student_name)} (${item.class_label}).\n\nIncident (${formatShortDate(item.incident_date)}): ${item.title}\nSeverity: ${item.severity.toUpperCase()}${item.action_taken ? `\nAction Taken: ${item.action_taken}` : ""}\n\nPlease contact the school office if you wish to discuss this matter.`;
    window.open(buildWhatsAppUrl(item.parent_phone, msg), "_blank", "noopener,noreferrer");
    const res = await fetch(`/api/school/student-life/discipline/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parent_notified: true }),
    });
    if (res.ok) {
      setNoticeMsg(`Marked parent notified for ${toTitleCase(item.student_name)}.`);
      await loadDiscipline();
    }
  }

  async function exportConduct() {
    if (conduct.length === 0) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(
      conduct.map((c) => ({
        Date: c.record_date,
        Student: toTitleCase(c.student_name),
        "Admission No": c.admission_no,
        Class: c.class_label,
        Term: c.term,
        Rating: c.rating,
        Punctuality: c.punctuality ?? "",
        "Behavior Note": c.behavior_note ?? "",
        Strengths: c.strengths ?? "",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Conduct Records");
    XLSX.writeFile(wb, `conduct-records-${getTodayIstString()}.xlsx`);
  }

  async function exportActivities() {
    if (activities.length === 0) return;
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(
      activities.map((a) => ({
        Date: a.activity_date,
        Student: toTitleCase(a.student_name),
        "Admission No": a.admission_no,
        Class: a.class_label,
        Activity: a.activity_name,
        Category: a.category,
        Level: a.level,
        Achievement: a.achievement ?? "",
        Remarks: a.remarks ?? "",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Activities");
    XLSX.writeFile(wb, `student-activities-${getTodayIstString()}.xlsx`);
  }

  async function handleDelete(kind: "discipline" | "conduct" | "activities", id: string) {
    if (!window.confirm("Delete this record?")) return;
    const res = await fetch(`/api/school/student-life/${kind}/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNoticeMsg("Record deleted.");
      if (kind === "discipline") await loadDiscipline();
      else if (kind === "conduct") await loadConduct();
      else await loadActivities();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Student Life &amp; Conduct Hub
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Discipline incidents, term conduct remarks, and co-curricular achievements.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() =>
              openModal(
                tab === "discipline"
                  ? "discipline"
                  : tab === "conduct"
                  ? "conduct"
                  : "activity"
              )
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {tab === "discipline"
              ? "Log Incident"
              : tab === "conduct"
              ? "Record Conduct"
              : "Add Activity"}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1 w-fit">
        {(
          [
            { id: "discipline", label: "Discipline Tracker" },
            { id: "conduct", label: "Conduct & Remarks" },
            { id: "activities", label: "Co-Curricular Activities" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              tab === t.id
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* TAB 1: Discipline */}
      {tab === "discipline" && (
        <div className="space-y-4">
          {tabErrors.discipline && (
            <InlineErrorState
              message={tabErrors.discipline}
              onRetry={() => void loadDiscipline()}
              retrying={discLoading}
            />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Open Cases</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-700">
                {!loadedTabs.discipline && !tabErrors.discipline ? (
                  <SkeletonBar className="h-7 w-12" />
                ) : !loadedTabs.discipline && tabErrors.discipline ? (
                  "—"
                ) : (
                  discKpis.open.toLocaleString("en-IN")
                )}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Severe Cases</span>
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-rose-700">
                {!loadedTabs.discipline && !tabErrors.discipline ? (
                  <SkeletonBar className="h-7 w-12" />
                ) : !loadedTabs.discipline && tabErrors.discipline ? (
                  "—"
                ) : (
                  discKpis.severe.toLocaleString("en-IN")
                )}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Resolved</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
                {!loadedTabs.discipline && !tabErrors.discipline ? (
                  <SkeletonBar className="h-7 w-12" />
                ) : !loadedTabs.discipline && tabErrors.discipline ? (
                  "—"
                ) : (
                  discKpis.resolved.toLocaleString("en-IN")
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:grid-cols-3">
            <select
              value={discClass}
              onChange={(e) => setDiscClass(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                </option>
              ))}
            </select>
            <select
              value={discSeverity}
              onChange={(e) => setDiscSeverity(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Severities</option>
              <option value="minor">Minor</option>
              <option value="moderate">Moderate</option>
              <option value="severe">Severe</option>
            </select>
            <select
              value={discStatus}
              onChange={(e) => setDiscStatus(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student &amp; Class</th>
                    <th className="px-4 py-3">Incident</th>
                    <th className="px-4 py-3">Severity</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!loadedTabs.discipline && !tabErrors.discipline ? (
                    <TableSkeletonRows rows={6} cols={5} />
                  ) : !loadedTabs.discipline && tabErrors.discipline ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-sm text-slate-500">
                        Unable to load incidents. Use Retry above to try again.
                      </td>
                    </tr>
                  ) : loadedTabs.discipline && !discLoading && !tabErrors.discipline && discipline.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-14 text-center text-sm text-slate-500">
                        No discipline incidents recorded.
                      </td>
                    </tr>
                  ) : (
                    discipline.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 align-top text-xs">
                          <p className="font-semibold text-slate-900">
                            {toTitleCase(d.student_name)}
                          </p>
                          <p className="text-slate-500">
                            {d.class_label} · {d.admission_no}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top text-xs">
                          <p className="font-semibold text-slate-900">{d.title}</p>
                          <p className="text-slate-500">
                            {formatShortDate(d.incident_date)} ·{" "}
                            <span className="capitalize">
                              {d.category.replace("_", " ")}
                            </span>
                          </p>
                          {d.action_taken && (
                            <p className="mt-0.5 text-slate-600">
                              Action: {d.action_taken}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                              SEVERITY_STYLE[d.severity] ?? SEVERITY_STYLE.minor
                            }`}
                          >
                            {d.severity}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top text-xs">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => void toggleDisciplineResolve(d)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                              d.status === "resolved"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {d.status}
                          </button>
                          {d.parent_notified && (
                            <span className="mt-1 block text-[10px] font-semibold text-emerald-600">
                              Parent Notified
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => void handleNotifyParent(d)}
                                title="Notify Parent on WhatsApp"
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#15803D]"
                              >
                                <WhatsAppIcon className="h-3.5 w-3.5" />
                                Notify
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void handleDelete("discipline", d.id)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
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

      {/* TAB 2: Conduct */}
      {tab === "conduct" && (
        <div className="space-y-4">
          {tabErrors.conduct && (
            <InlineErrorState
              message={tabErrors.conduct}
              onRetry={() => void loadConduct()}
              retrying={condLoading}
            />
          )}
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={condClass}
                onChange={(e) => setCondClass(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - {c.section}
                  </option>
                ))}
              </select>
              <select
                value={condTerm}
                onChange={(e) => setCondTerm(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Terms</option>
                <option value="Term 1">Term 1</option>
                <option value="Term 2">Term 2</option>
                <option value="Annual">Annual</option>
              </select>
              <select
                value={condRating}
                onChange={(e) => setCondRating(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Ratings</option>
                {CONDUCT_RATINGS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void exportConduct()}
              disabled={conduct.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export (.xlsx)
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Term / Date</th>
                    <th className="px-4 py-3">Rating</th>
                    <th className="px-4 py-3">Behavior &amp; Strengths</th>
                    {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!loadedTabs.conduct && !tabErrors.conduct ? (
                    <TableSkeletonRows rows={6} cols={canEdit ? 5 : 4} />
                  ) : !loadedTabs.conduct && tabErrors.conduct ? (
                    <tr>
                      <td
                        colSpan={canEdit ? 5 : 4}
                        className="py-12 text-center text-sm text-slate-500"
                      >
                        Unable to load conduct records. Use Retry above to try again.
                      </td>
                    </tr>
                  ) : loadedTabs.conduct && !condLoading && !tabErrors.conduct && conduct.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canEdit ? 5 : 4}
                        className="py-14 text-center text-sm text-slate-500"
                      >
                        No conduct evaluations logged yet.
                      </td>
                    </tr>
                  ) : (
                    conduct.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 align-top text-xs">
                          <p className="font-semibold text-slate-900">
                            {toTitleCase(c.student_name)}
                          </p>
                          <p className="text-slate-500">
                            {c.class_label} · {c.admission_no}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top text-xs">
                          <p className="font-semibold text-slate-800">{c.term}</p>
                          <p className="tabular-nums text-slate-500">
                            {formatShortDate(c.record_date)}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              RATING_STYLE[c.rating] ?? RATING_STYLE.Good
                            }`}
                          >
                            {c.rating}
                          </span>
                          {c.punctuality && (
                            <p className="mt-1 text-[10px] text-slate-500">
                              Punctuality: {c.punctuality}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-xs max-w-sm">
                          {c.behavior_note && (
                            <p className="text-slate-700">{c.behavior_note}</p>
                          )}
                          {c.strengths && (
                            <p className="mt-0.5 text-emerald-700">
                              Strengths: {c.strengths}
                            </p>
                          )}
                        </td>
                        {canEdit && (
                          <td className="px-4 py-3 align-top text-right">
                            <button
                              type="button"
                              onClick={() => void handleDelete("conduct", c.id)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Activities */}
      {tab === "activities" && (
        <div className="space-y-4">
          {tabErrors.activities && (
            <InlineErrorState
              message={tabErrors.activities}
              onRetry={() => void loadActivities()}
              retrying={actLoading}
            />
          )}
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 max-w-md">
              <select
                value={actCategory}
                onChange={(e) => setActCategory(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Categories</option>
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace("_", " ").toUpperCase()}
                  </option>
                ))}
              </select>
              <select
                value={actLevel}
                onChange={(e) => setActLevel(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Levels</option>
                {ACTIVITY_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void exportActivities()}
              disabled={activities.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export (.xlsx)
            </button>
          </div>

          {!loadedTabs.activities && !tabErrors.activities ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
                >
                  <div className="flex gap-2">
                    <SkeletonBar className="h-4 w-16 rounded-full" />
                    <SkeletonBar className="h-4 w-20 rounded-full" />
                  </div>
                  <SkeletonBar className="mt-3 h-4 w-3/4" />
                  <SkeletonBar className="mt-2 h-3 w-1/2" />
                  <SkeletonBar className="mt-2 h-3 w-24" />
                </div>
              ))}
            </div>
          ) : !loadedTabs.activities && tabErrors.activities ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500">
              Unable to load activities. Use Retry above to try again.
            </div>
          ) : loadedTabs.activities && !actLoading && !tabErrors.activities && activities.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-sm text-slate-500">
              No co-curricular achievements added yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {activities.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                        <Award className="h-3 w-3" />
                        {a.level}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                        {a.category.replace("_", " ")}
                      </span>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void handleDelete("activities", a.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-slate-900">
                    {a.activity_name}
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-slate-700">
                    {toTitleCase(a.student_name)} ({a.class_label})
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-400">
                    {formatShortDate(a.activity_date)}
                  </p>
                  {a.achievement && (
                    <span className="mt-2 inline-flex rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                      {a.achievement}
                    </span>
                  )}
                  {a.remarks && (
                    <p className="mt-1.5 text-xs text-slate-500">{a.remarks}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Shared Create Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onClick={() => setModalMode(null)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {modalMode === "discipline"
                  ? "Log Discipline Incident"
                  : modalMode === "conduct"
                  ? "Record Term Conduct"
                  : "Add Co-Curricular Activity"}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {/* Student Picker */}
              <div>
                <p className="text-xs font-semibold text-slate-700">Student *</p>
                {selectedStudent ? (
                  <div className="mt-1 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs">
                    <div>
                      <p className="font-bold text-indigo-950">
                        {toTitleCase(selectedStudent.full_name)}
                      </p>
                      <p className="text-indigo-700">
                        {selectedStudent.admission_no}
                        {selectedStudent.class_name
                          ? ` · ${selectedStudent.class_name}-${selectedStudent.class_section ?? ""}`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(null)}
                      className="text-indigo-600 hover:underline"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="mt-1 space-y-1.5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        value={studentQuery}
                        onChange={(e) => setStudentQuery(e.target.value)}
                        placeholder="Search student name or admission no..."
                        className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-indigo-400 focus:outline-none"
                      />
                    </div>
                    {studentHits.length > 0 && (
                      <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-1">
                        {studentHits.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSelectedStudent(s)}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-indigo-50"
                          >
                            <span className="font-semibold text-slate-800">
                              {toTitleCase(s.full_name)} ({s.admission_no})
                            </span>
                            <span className="text-slate-500">
                              {s.class_name ? `${s.class_name}-${s.class_section ?? ""}` : ""}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {modalMode === "discipline" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Date
                      <input
                        type="date"
                        value={discForm.incident_date}
                        onChange={(e) =>
                          setDiscForm((f) => ({ ...f, incident_date: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Severity
                      <select
                        value={discForm.severity}
                        onChange={(e) =>
                          setDiscForm((f) => ({ ...f, severity: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                      >
                        <option value="minor">Minor</option>
                        <option value="moderate">Moderate</option>
                        <option value="severe">Severe</option>
                      </select>
                    </label>
                  </div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Category
                    <select
                      value={discForm.category}
                      onChange={(e) =>
                        setDiscForm((f) => ({ ...f, category: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    >
                      {DISCIPLINE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c.replace("_", " ").toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Incident Title *
                    <input
                      required
                      value={discForm.title}
                      onChange={(e) =>
                        setDiscForm((f) => ({ ...f, title: e.target.value }))
                      }
                      placeholder="e.g., Repeated uniform non-compliance"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Action Taken
                    <input
                      value={discForm.action_taken}
                      onChange={(e) =>
                        setDiscForm((f) => ({ ...f, action_taken: e.target.value }))
                      }
                      placeholder="e.g., Verbal warning & parent call"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Description
                    <textarea
                      rows={2}
                      value={discForm.description}
                      onChange={(e) =>
                        setDiscForm((f) => ({ ...f, description: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </>
              )}

              {modalMode === "conduct" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Term
                      <select
                        value={condForm.term}
                        onChange={(e) =>
                          setCondForm((f) => ({ ...f, term: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                      >
                        <option value="Term 1">Term 1</option>
                        <option value="Term 2">Term 2</option>
                        <option value="Annual">Annual</option>
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Overall Rating
                      <select
                        value={condForm.rating}
                        onChange={(e) =>
                          setCondForm((f) => ({ ...f, rating: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                      >
                        {CONDUCT_RATINGS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Date
                      <input
                        type="date"
                        value={condForm.record_date}
                        onChange={(e) =>
                          setCondForm((f) => ({ ...f, record_date: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Punctuality
                      <input
                        value={condForm.punctuality}
                        onChange={(e) =>
                          setCondForm((f) => ({ ...f, punctuality: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Behavior Note
                    <textarea
                      rows={2}
                      value={condForm.behavior_note}
                      onChange={(e) =>
                        setCondForm((f) => ({ ...f, behavior_note: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Strengths
                    <input
                      value={condForm.strengths}
                      onChange={(e) =>
                        setCondForm((f) => ({ ...f, strengths: e.target.value }))
                      }
                      placeholder="e.g., Helpful, leadership, neat work"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </>
              )}

              {modalMode === "activity" && (
                <>
                  <label className="block text-xs font-semibold text-slate-700">
                    Activity / Competition Name *
                    <input
                      required
                      value={actForm.activity_name}
                      onChange={(e) =>
                        setActForm((f) => ({ ...f, activity_name: e.target.value }))
                      }
                      placeholder="e.g., Inter-School Science Exhibition"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Category
                      <select
                        value={actForm.category}
                        onChange={(e) =>
                          setActForm((f) => ({ ...f, category: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs font-normal"
                      >
                        {ACTIVITY_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c.replace("_", " ").toUpperCase()}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Level
                      <select
                        value={actForm.level}
                        onChange={(e) =>
                          setActForm((f) => ({ ...f, level: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs font-normal"
                      >
                        {ACTIVITY_LEVELS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Date
                      <input
                        type="date"
                        value={actForm.activity_date}
                        onChange={(e) =>
                          setActForm((f) => ({ ...f, activity_date: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs font-normal"
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Achievement / Award
                    <input
                      value={actForm.achievement}
                      onChange={(e) =>
                        setActForm((f) => ({ ...f, achievement: e.target.value }))
                      }
                      placeholder="e.g., 1st Prize / Gold Medal"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Remarks
                    <textarea
                      rows={2}
                      value={actForm.remarks}
                      onChange={(e) =>
                        setActForm((f) => ({ ...f, remarks: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedStudent || isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Record
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
