"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { AlertCircle, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import { getTodayIstString } from "@/lib/attendance/format";

interface Opt {
  id: string;
  name: string;
  section?: string;
}

interface LogEntry {
  id: string;
  class_label: string;
  subject_name: string;
  period_no: number | null;
  topic_taught: string;
  classwork: string | null;
  homework: string | null;
}

interface PlanItem {
  id: string;
  class_label: string;
  subject_name: string;
  title: string;
  start_date: string;
  status: string;
  review_status?: string | null;
  reviewer_remarks?: string | null;
}

interface NoticeItem {
  id: string;
  title: string;
  body: string;
  audience: string;
  class_label: string | null;
  priority: string;
  created_at: string;
}

const NEXT_STATUS: Record<string, string> = {
  planned: "in_progress",
  in_progress: "completed",
  completed: "planned",
};

export default function TeacherDiaryPage() {
  const sp = useSearchParams();
  const initialTab =
    sp.get("tab") === "plans"
      ? "plans"
      : sp.get("tab") === "notices"
      ? "notices"
      : "logbook";

  const [tab, setTab] = useState<"logbook" | "plans" | "notices">(initialTab);
  const [classes, setClasses] = useState<Opt[]>([]);
  const [subjects, setSubjects] = useState<Opt[]>([]);
  const [classSubjectIds, setClassSubjectIds] = useState<Record<string, string[]>>({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [date, setDate] = useState(getTodayIstString());
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [logForm, setLogForm] = useState({
    class_id: "",
    subject_id: "",
    period_no: "1",
    topic_taught: "",
    classwork: "",
    homework: "",
  });
  const [planForm, setPlanForm] = useState({
    class_id: "",
    subject_id: "",
    title: "",
    start_date: getTodayIstString(),
    objectives: "",
  });
  const [noticeForm, setNoticeForm] = useState({
    class_id: "",
    title: "",
    body: "",
    priority: "normal",
  });

  const diaryKey =
    tab === "logbook"
      ? `/api/teacher/logbook?date=${encodeURIComponent(date)}`
      : tab === "plans"
      ? "/api/teacher/lesson-plans"
      : "/api/teacher/notices";

  const {
    data: swrDiary,
    isLoading: swrLoading,
    mutate: mutateDiary,
  } = useSWR<{
    entries?: LogEntry[];
    plans?: PlanItem[];
    notices?: NoticeItem[];
    classes?: Opt[];
    subjects?: Opt[];
    classSubjectIds?: Record<string, string[]>;
  }>(diaryKey);

  useEffect(() => {
    setLoading(swrLoading && !swrDiary);
  }, [swrLoading, swrDiary]);

  useEffect(() => {
    if (!swrDiary) return;
    if (swrDiary.classes) setClasses(swrDiary.classes);
    if (swrDiary.subjects) setSubjects(swrDiary.subjects);
    if (swrDiary.classSubjectIds) setClassSubjectIds(swrDiary.classSubjectIds);
    const map = swrDiary.classSubjectIds ?? {};
    const allSubs = swrDiary.subjects ?? [];
    const pickFirstSubject = (cid: string, current: string) => {
      const mapped = map[cid];
      const pool =
        mapped && mapped.length > 0
          ? allSubs.filter((s) => mapped.includes(s.id))
          : allSubs;
      const list = pool.length > 0 ? pool : allSubs;
      if (current && list.some((s) => s.id === current)) return current;
      return list[0]?.id || "";
    };
    if (tab === "logbook") {
      setLogs(swrDiary.entries ?? []);
      setLogForm((f) => {
        const nextClass = f.class_id || swrDiary.classes?.[0]?.id || "";
        return {
          ...f,
          class_id: nextClass,
          subject_id: pickFirstSubject(nextClass, f.subject_id),
        };
      });
    } else if (tab === "plans") {
      setPlans(swrDiary.plans ?? []);
      setPlanForm((f) => {
        const nextClass = f.class_id || swrDiary.classes?.[0]?.id || "";
        return {
          ...f,
          class_id: nextClass,
          subject_id: pickFirstSubject(nextClass, f.subject_id),
        };
      });
    } else {
      setNotices(swrDiary.notices ?? []);
      setNoticeForm((f) => ({
        ...f,
        class_id: f.class_id || swrDiary.classes?.[0]?.id || "",
      }));
    }
  }, [swrDiary, tab]);

  const getSubjectsForClass = useMemo(() => {
    return (cid: string): Opt[] => {
      const mapped = classSubjectIds[cid];
      if (mapped && mapped.length > 0) {
        const filtered = subjects.filter((s) => mapped.includes(s.id));
        if (filtered.length > 0) return filtered;
      }
      return subjects;
    };
  }, [classSubjectIds, subjects]);

  const logSubjects = useMemo(
    () => getSubjectsForClass(logForm.class_id),
    [getSubjectsForClass, logForm.class_id]
  );
  const planSubjects = useMemo(
    () => getSubjectsForClass(planForm.class_id),
    [getSubjectsForClass, planForm.class_id]
  );

  const loadData = async () => {
    await mutateDiary();
  };

  async function saveLog(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    const res = await fetch("/api/teacher/logbook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...logForm, log_date: date }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Failed to save log entry.");
      return;
    }
    setLogForm((f) => ({ ...f, topic_taught: "", classwork: "", homework: "" }));
    setMsg("CW/HW saved!");
    await loadData();
  }

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    const res = await fetch("/api/teacher/lesson-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(planForm),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Failed to create plan.");
      return;
    }
    setPlanForm((f) => ({ ...f, title: "", objectives: "" }));
    setMsg("Lesson plan added!");
    await loadData();
  }

  async function saveNotice(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    const res = await fetch("/api/teacher/notices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(noticeForm),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Failed to post notice.");
      return;
    }
    setNoticeForm((f) => ({ ...f, title: "", body: "" }));
    setMsg("Class notice published!");
    await loadData();
  }

  return (
    <div className="space-y-4">
      <div className="flex rounded-xl bg-slate-200/70 p-1">
        {(
          [
            { id: "logbook", label: "CW / HW" },
            { id: "plans", label: "Lesson Plans" },
            { id: "notices", label: "Notices" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setMsg(null);
              setError(null);
            }}
            className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
              tab === t.id
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {msg}
        </div>
      )}

      {tab === "logbook" && (
        <div className="space-y-3">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          />
          <form onSubmit={saveLog} className="erp-card space-y-2.5 rounded-2xl p-4">
            <div className="grid grid-cols-3 gap-2">
              <select
                required
                value={logForm.class_id}
                onChange={(e) => {
                  const nextClass = e.target.value;
                  const nextPool = getSubjectsForClass(nextClass);
                  setLogForm((f) => ({
                    ...f,
                    class_id: nextClass,
                    subject_id: nextPool.some((s) => s.id === f.subject_id)
                      ? f.subject_id
                      : nextPool[0]?.id || "",
                  }));
                }}
                className="rounded-xl border border-slate-200 px-2 py-2 text-xs"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}-{c.section}
                  </option>
                ))}
              </select>
              <select
                required
                value={logForm.subject_id}
                onChange={(e) => setLogForm((f) => ({ ...f, subject_id: e.target.value }))}
                className="rounded-xl border border-slate-200 px-2 py-2 text-xs"
              >
                {logSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={logForm.period_no}
                onChange={(e) => setLogForm((f) => ({ ...f, period_no: e.target.value }))}
                className="rounded-xl border border-slate-200 px-2 py-2 text-xs"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    P{n}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              placeholder="Topic taught..."
              value={logForm.topic_taught}
              onChange={(e) => setLogForm((f) => ({ ...f, topic_taught: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              placeholder="Classwork (optional)"
              value={logForm.classwork}
              onChange={(e) => setLogForm((f) => ({ ...f, classwork: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              placeholder="Homework (optional)"
              value={logForm.homework}
              onChange={(e) => setLogForm((f) => ({ ...f, homework: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="nz-accent-btn inline-flex w-full items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Log Entry
            </button>
          </form>

          {loading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          ) : (
            logs.map((l) => (
              <div key={l.id} className="erp-card flex justify-between gap-2 rounded-2xl p-3.5 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-900">
                    {l.period_no ? `P${l.period_no} · ` : ""}
                    {l.class_label} — {l.subject_name}
                  </p>
                  <p className="font-medium text-slate-700">{l.topic_taught}</p>
                  {l.homework && (
                    <p className="text-indigo-600">HW: {l.homework}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/teacher/logbook?id=${l.id}`, { method: "DELETE" });
                    await loadData();
                  }}
                  className="text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "plans" && (
        <div className="space-y-3">
          <form onSubmit={savePlan} className="erp-card space-y-2.5 rounded-2xl p-4">
            <div className="grid grid-cols-2 gap-2">
              <select
                required
                value={planForm.class_id}
                onChange={(e) => {
                  const nextClass = e.target.value;
                  const nextPool = getSubjectsForClass(nextClass);
                  setPlanForm((f) => ({
                    ...f,
                    class_id: nextClass,
                    subject_id: nextPool.some((s) => s.id === f.subject_id)
                      ? f.subject_id
                      : nextPool[0]?.id || "",
                  }));
                }}
                className="rounded-xl border border-slate-200 px-2 py-2 text-xs"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}-{c.section}
                  </option>
                ))}
              </select>
              <select
                required
                value={planForm.subject_id}
                onChange={(e) => setPlanForm((f) => ({ ...f, subject_id: e.target.value }))}
                className="rounded-xl border border-slate-200 px-2 py-2 text-xs"
              >
                {planSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              placeholder="Lesson plan title..."
              value={planForm.title}
              onChange={(e) => setPlanForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="nz-accent-btn inline-flex w-full items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Lesson Plan
            </button>
          </form>

          {loading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          ) : (
            plans.map((p) => {
              const reviewKey = p.review_status || "pending";
              return (
              <div key={p.id} className="erp-card space-y-2 rounded-2xl p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{p.title}</p>
                    <p className="text-slate-500">
                      {p.class_label} · {p.subject_name} · {formatShortDate(p.start_date)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/teacher/lesson-plans", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          id: p.id,
                          status: NEXT_STATUS[p.status] ?? "in_progress",
                        }),
                      });
                      await loadData();
                    }}
                    className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold capitalize text-indigo-700"
                  >
                    {p.status.replace("_", " ")}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      reviewKey === "approved"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : reviewKey === "needs_revision"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-slate-200 bg-slate-100 text-slate-600"
                    }`}
                  >
                    {reviewKey === "approved"
                      ? "Approved"
                      : reviewKey === "needs_revision"
                        ? "Needs Revision"
                        : "Pending Review"}
                  </span>
                </div>
                {p.reviewer_remarks && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900">
                    <strong>Supervisor Remark:</strong> {p.reviewer_remarks}
                  </p>
                )}
              </div>
              );
            })
          )}
        </div>
      )}

      {tab === "notices" && (
        <div className="space-y-3">
          {classes.length > 0 && (
            <form onSubmit={saveNotice} className="erp-card space-y-2.5 rounded-2xl p-4">
              <p className="text-xs font-bold text-slate-900">Post Class Notice</p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  required
                  value={noticeForm.class_id}
                  onChange={(e) => setNoticeForm((f) => ({ ...f, class_id: e.target.value }))}
                  className="rounded-xl border border-slate-200 px-2 py-2 text-xs"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}-{c.section}
                    </option>
                  ))}
                </select>
                <select
                  value={noticeForm.priority}
                  onChange={(e) => setNoticeForm((f) => ({ ...f, priority: e.target.value }))}
                  className="rounded-xl border border-slate-200 px-2 py-2 text-xs"
                >
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <input
                required
                placeholder="Notice title..."
                value={noticeForm.title}
                onChange={(e) => setNoticeForm((f) => ({ ...f, title: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                required
                rows={2}
                placeholder="Message for students & parents..."
                value={noticeForm.body}
                onChange={(e) => setNoticeForm((f) => ({ ...f, body: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="nz-accent-btn w-full rounded-xl py-2 text-xs font-bold"
              >
                Publish Class Notice
              </button>
            </form>
          )}

          {loading ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          ) : (
            notices.map((n) => (
              <div key={n.id} className="erp-card rounded-2xl p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-slate-900">{n.title}</p>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                    {n.class_label ?? n.audience}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-line text-slate-600">{n.body}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
