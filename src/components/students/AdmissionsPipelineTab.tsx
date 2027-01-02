"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Printer,
  Search,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { ModalPortal } from "@/components/ui/ModalPortal";
import { formatShortDate } from "@/components/super-admin/helpers";
import { formatTenDigitIndianPhone } from "@/lib/attendance/format";
import { formatINR } from "@/lib/fees/calc";
import { toTitleCase } from "@/lib/format/text";
import { STUDENT_GENDERS } from "@/types/students";
import type { AdmissionApplicationItem } from "@/app/api/school/admissions/pipeline/route";

interface PipelineResponse {
  applications: AdmissionApplicationItem[];
  stageCounts: Record<string, number>;
  classes: { id: string; name: string; section: string }[];
  activeSessionId: string | null;
  activeSessionName: string | null;
}

const STAGE_PILLS = [
  { id: "all", label: "All" },
  { id: "registered", label: "Registered" },
  { id: "admitted", label: "Admitted" },
  { id: "enrolled", label: "Enrolled" },
  { id: "rejected", label: "Rejected" },
  { id: "cancelled", label: "Cancelled" },
] as const;

function stageBadgeClasses(stage: string): string {
  switch (stage) {
    case "registered":
      return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800";
    case "admitted":
      return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800";
    case "enrolled":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800";
    case "rejected":
    case "cancelled":
      return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export function AdmissionsPipelineTab() {
  const { activeSessionId, school } = useSchoolContext();
  const [stage, setStage] = useState("all");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const qs = new URLSearchParams();
  if (activeSessionId) qs.set("sessionId", activeSessionId);
  if (stage !== "all") qs.set("stage", stage);
  const { data, isLoading, error, mutate } = useSWR<PipelineResponse>(
    `/api/school/admissions/pipeline?${qs.toString()}`
  );

  // New Registration Modal
  const [newOpen, setNewOpen] = useState(false);
  const [regForm, setRegForm] = useState({
    student_name: "",
    gender: "Male",
    dob: "",
    applying_class_id: "",
    father_name: "",
    mother_name: "",
    phone: "",
    whatsapp_number: "",
    village: "",
    previous_school: "",
    reg_fee_amount: "0",
    payment_mode: "cash",
    notes: "",
  });
  const [savingReg, setSavingReg] = useState(false);
  const [regErr, setRegErr] = useState<string | null>(null);

  // Mark Admitted Modal
  const [admitTarget, setAdmitTarget] = useState<AdmissionApplicationItem | null>(
    null
  );
  const [admitForm, setAdmitForm] = useState({
    admission_fee_amount: "0",
    payment_mode: "cash",
    notes: "",
  });
  const [savingAdmit, setSavingAdmit] = useState(false);

  // Close (Reject/Cancel) Modal
  const [closeTarget, setCloseTarget] = useState<AdmissionApplicationItem | null>(
    null
  );
  const [closeForm, setCloseForm] = useState({
    stage: "rejected" as "rejected" | "cancelled",
    notes: "",
  });
  const [savingClose, setSavingClose] = useState(false);

  // Enroll busy id
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  // Printable mini receipt state
  const [receiptView, setReceiptView] = useState<{
    app: AdmissionApplicationItem;
    type: "reg" | "admit";
  } | null>(null);

  const classes = useMemo(() => data?.classes ?? [], [data?.classes]);
  const applications = useMemo(
    () => data?.applications ?? [],
    [data?.applications]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return applications;
    return applications.filter((a) =>
      `${a.reg_no} ${a.student_name} ${a.father_name ?? ""} ${a.phone} ${a.village ?? ""} ${a.applying_class_label ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [applications, search]);

  async function handleCreateRegistration(e: React.FormEvent) {
    e.preventDefault();
    setRegErr(null);
    setSavingReg(true);
    try {
      const res = await fetch("/api/school/admissions/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academic_session_id: activeSessionId,
          ...regForm,
          reg_fee_amount: Number(regForm.reg_fee_amount) || 0,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        application?: AdmissionApplicationItem;
      };
      if (!res.ok || !json.application) {
        setRegErr(json.error || "Failed to register application.");
        return;
      }
      setNewOpen(false);
      setRegForm({
        student_name: "",
        gender: "Male",
        dob: "",
        applying_class_id: classes[0]?.id ?? "",
        father_name: "",
        mother_name: "",
        phone: "",
        whatsapp_number: "",
        village: "",
        previous_school: "",
        reg_fee_amount: "0",
        payment_mode: "cash",
        notes: "",
      });
      setToast(
        `Registered ${json.application.student_name} (${json.application.reg_no})${
          json.application.reg_receipt_no
            ? ` · Receipt ${json.application.reg_receipt_no}`
            : ""
        }.`
      );
      await mutate();
      if (Number(json.application.reg_fee_amount) > 0) {
        setReceiptView({
          app: {
            ...json.application,
            applying_class_label:
              classes.find((c) => c.id === json.application?.applying_class_id)
                ? `${classes.find((c) => c.id === json.application?.applying_class_id)!.name} - ${classes.find((c) => c.id === json.application?.applying_class_id)!.section}`
                : null,
          },
          type: "reg",
        });
      }
    } finally {
      setSavingReg(false);
    }
  }

  async function handleMarkAdmitted(e: React.FormEvent) {
    e.preventDefault();
    if (!admitTarget) return;
    setActionError(null);
    setSavingAdmit(true);
    try {
      const res = await fetch(
        `/api/school/admissions/pipeline/${admitTarget.id}/admit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            admission_fee_amount: Number(admitForm.admission_fee_amount) || 0,
            payment_mode: admitForm.payment_mode,
            notes: admitForm.notes,
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        application?: AdmissionApplicationItem;
      };
      if (!res.ok) {
        setActionError(json.error || "Failed to mark admitted.");
        return;
      }
      const prev = admitTarget;
      setAdmitTarget(null);
      setToast(
        `Marked ${prev.student_name} as Admitted${
          json.application?.admission_receipt_no
            ? ` · Receipt ${json.application.admission_receipt_no}`
            : ""
        }.`
      );
      await mutate();
      if (json.application && Number(json.application.admission_fee_amount) > 0) {
        setReceiptView({
          app: { ...prev, ...json.application },
          type: "admit",
        });
      }
    } finally {
      setSavingAdmit(false);
    }
  }

  async function handleEnrollOneClick(app: AdmissionApplicationItem) {
    if (
      !window.confirm(
        `Enroll "${app.student_name}" directly as an active Student in ${app.applying_class_label ?? "assigned class"}? Zero re-typing required.`
      )
    ) {
      return;
    }
    setActionError(null);
    setEnrollingId(app.id);
    try {
      const res = await fetch(
        `/api/school/admissions/pipeline/${app.id}/enroll`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        student?: { admission_no: string; full_name: string };
        familyCode?: string;
        classLabel?: string;
      };
      if (!res.ok || !json.student) {
        setActionError(json.error || "Failed to enroll student.");
        return;
      }
      setToast(
        `Enrolled ${json.student.full_name} → Adm No: ${json.student.admission_no} (${json.classLabel}, Family: ${json.familyCode}).`
      );
      await mutate();
    } finally {
      setEnrollingId(null);
    }
  }

  async function handleCloseSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!closeTarget) return;
    setActionError(null);
    setSavingClose(true);
    try {
      const res = await fetch(
        `/api/school/admissions/pipeline/${closeTarget.id}/close`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(closeForm),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setActionError(json.error || "Failed to close application.");
        return;
      }
      setToast(`Marked ${closeTarget.reg_no} as ${closeForm.stage}.`);
      setCloseTarget(null);
      await mutate();
    } finally {
      setSavingClose(false);
    }
  }

  const displaySchool = toTitleCase(school.name) || school.name;

  return (
    <div className="space-y-4">
      {/* Stage Pills & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STAGE_PILLS.map((p) => {
            const active = stage === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setStage(p.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-[#0F172A] text-white shadow-xs dark:bg-indigo-600"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span>{p.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {data?.stageCounts[p.id] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setRegErr(null);
            setRegForm((f) => ({
              ...f,
              applying_class_id: f.applying_class_id || classes[0]?.id || "",
            }));
            setNewOpen(true);
          }}
          className="nz-accent-btn inline-flex items-center justify-center gap-1.5 self-start rounded-2xl px-4 py-2 text-xs font-bold shadow-md shadow-indigo-500/25"
        >
          <Plus className="h-4 w-4" />
          New Registration
        </button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search reg no, student, father, phone, village..."
          className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
        />
      </div>

      {toast && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {toast}
          </span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {(actionError || error) && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{actionError || (error instanceof Error ? error.message : "Failed to load pipeline.")}</span>
        </div>
      )}

      {/* Pipeline List */}
      <div className="erp-card overflow-hidden rounded-3xl">
        {isLoading && !data ? (
          <div className="divide-y divide-[var(--border)] p-4" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 py-3">
                <div className="space-y-1.5">
                  <SkeletonBar className="h-3.5 w-32" />
                  <SkeletonBar className="h-2.5 w-20" />
                </div>
                <SkeletonBar className="h-3.5 w-40" />
                <SkeletonBar className="h-3.5 w-28" />
                <SkeletonBar className="h-7 w-24 rounded-lg" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No applications in this stage yet. Click{" "}
            <strong>+ New Registration</strong> to start.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] divide-y divide-slate-100 text-left text-xs">
              <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Reg No &amp; Stage</th>
                  <th className="px-4 py-3">Student &amp; Class</th>
                  <th className="px-4 py-3">Parent &amp; Contact</th>
                  <th className="px-4 py-3">Fees &amp; Receipts</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((app) => {
                  const ten = formatTenDigitIndianPhone(
                    app.whatsapp_number || app.phone
                  );
                  return (
                    <tr key={app.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-mono font-bold text-slate-900">
                          {app.reg_no}
                        </p>
                        <span
                          className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${stageBadgeClasses(
                            app.stage
                          )}`}
                        >
                          {app.stage}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">
                          {toTitleCase(app.student_name)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {app.applying_class_label ?? "Class not set"}
                          {app.village ? ` · ${app.village}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">
                          {toTitleCase(app.father_name) || "—"}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                          <span>{app.phone}</span>
                          {ten && (
                            <a
                              href={`https://wa.me/91${ten}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center text-[#16A34A] transition hover:text-[#15803D] dark:text-[#25D366]"
                              title="WhatsApp"
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        {app.reg_fee_amount > 0 && (
                          <button
                            type="button"
                            onClick={() => setReceiptView({ app, type: "reg" })}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800 hover:bg-sky-100"
                          >
                            <Printer className="h-3 w-3" />
                            Reg: {formatINR(app.reg_fee_amount)}{" "}
                            {app.reg_receipt_no ? `(${app.reg_receipt_no})` : ""}
                          </button>
                        )}
                        {app.admission_fee_amount > 0 && (
                          <button
                            type="button"
                            onClick={() => setReceiptView({ app, type: "admit" })}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            <Printer className="h-3 w-3" />
                            Adm: {formatINR(app.admission_fee_amount)}{" "}
                            {app.admission_receipt_no
                              ? `(${app.admission_receipt_no})`
                              : ""}
                          </button>
                        )}
                        {app.reg_fee_amount === 0 &&
                          app.admission_fee_amount === 0 && (
                            <span className="text-[11px] text-slate-400">
                              No fees recorded
                            </span>
                          )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {app.stage === "registered" && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdmitTarget(app);
                                setAdmitForm({
                                  admission_fee_amount: "0",
                                  payment_mode: app.payment_mode || "cash",
                                  notes: "",
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              Mark Admitted
                            </button>
                          )}

                          {(app.stage === "registered" ||
                            app.stage === "admitted") && (
                            <>
                              <button
                                type="button"
                                disabled={enrollingId === app.id}
                                onClick={() => void handleEnrollOneClick(app)}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {enrollingId === app.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <UserPlus className="h-3.5 w-3.5" />
                                )}
                                Enroll as Student
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCloseTarget(app);
                                  setCloseForm({ stage: "rejected", notes: "" });
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                                title="Reject or Cancel"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}

                          {app.stage === "enrolled" && app.converted_student_id && (
                            <Link
                              href="/dashboard/students"
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                            >
                              View in Directory →
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* + New Registration Modal */}
      <ModalPortal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        ariaLabelledBy="new-reg-modal-title"
        maxWidthClass="max-w-lg"
        panelClassName="rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-[#262626]">
          <div>
            <h2
              id="new-reg-modal-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              New Registration (Enquiry → Pipeline)
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Auto-generates REG-YYYY-NNN &amp; optional REGF receipt.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNewOpen(false)}
            aria-label="Close new registration dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <form
          onSubmit={(e) => void handleCreateRegistration(e)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="sidebar-scroll flex-1 space-y-3.5 overflow-y-auto p-5">
            {regErr && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                {regErr}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="reg-student-name"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Student Name *
                </label>
                <input
                  id="reg-student-name"
                  required
                  value={regForm.student_name}
                  onChange={(e) =>
                    setRegForm((f) => ({ ...f, student_name: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Applying Class
                  </label>
                  <select
                    value={regForm.applying_class_id}
                    onChange={(e) =>
                      setRegForm((f) => ({
                        ...f,
                        applying_class_id: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select class...</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.section}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Gender
                  </label>
                  <select
                    value={regForm.gender}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, gender: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {STUDENT_GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Father&apos;s Name
                  </label>
                  <input
                    value={regForm.father_name}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, father_name: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Mother&apos;s Name
                  </label>
                  <input
                    value={regForm.mother_name}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, mother_name: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Mobile Number *
                  </label>
                  <input
                    required
                    value={regForm.phone}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, phone: e.target.value }))
                    }
                    placeholder="10-digit mobile"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={regForm.dob}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, dob: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Village / Area
                  </label>
                  <input
                    value={regForm.village}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, village: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Previous School
                  </label>
                  <input
                    value={regForm.previous_school}
                    onChange={(e) =>
                      setRegForm((f) => ({
                        ...f,
                        previous_school: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Registration Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={regForm.reg_fee_amount}
                    onChange={(e) =>
                      setRegForm((f) => ({
                        ...f,
                        reg_fee_amount: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Payment Mode
                  </label>
                  <select
                    value={regForm.payment_mode}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, payment_mode: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="online">Online</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Notes
                  </label>
                  <textarea
                    rows={2}
                    value={regForm.notes}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, notes: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-[#262626] dark:bg-[#171717]">
              <button
                type="button"
                onClick={() => setNewOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReg}
                className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                {savingReg && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Register Applicant
              </button>
            </div>
          </form>
      </ModalPortal>

      {/* Mark Admitted Modal */}
      <ModalPortal
        open={Boolean(admitTarget)}
        onClose={() => setAdmitTarget(null)}
        ariaLabel="Mark Admitted"
        maxWidthClass="max-w-sm"
        panelClassName="rounded-3xl"
      >
        {admitTarget && (
          <>
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-[#262626]">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Mark Admitted
                </h2>
                <p className="text-xs text-slate-500">
                  {admitTarget.reg_no} · {admitTarget.student_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdmitTarget(null)}
                aria-label="Close mark admitted dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleMarkAdmitted(e)}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="sidebar-scroll flex-1 space-y-3.5 overflow-y-auto p-5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Admission Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={admitForm.admission_fee_amount}
                    onChange={(e) =>
                      setAdmitForm((f) => ({
                        ...f,
                        admission_fee_amount: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Payment Mode
                  </label>
                  <select
                    value={admitForm.payment_mode}
                    onChange={(e) =>
                      setAdmitForm((f) => ({ ...f, payment_mode: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="online">Online</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Notes
                  </label>
                  <input
                    value={admitForm.notes}
                    onChange={(e) =>
                      setAdmitForm((f) => ({ ...f, notes: e.target.value }))
                    }
                    placeholder="Optional remark"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-[#262626]">
                <button
                  type="button"
                  onClick={() => setAdmitTarget(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdmit}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {savingAdmit ? "Saving..." : "Confirm Admitted"}
                </button>
              </div>
            </form>
          </>
        )}
      </ModalPortal>

      {/* Reject / Cancel Modal */}
      <ModalPortal
        open={Boolean(closeTarget)}
        onClose={() => setCloseTarget(null)}
        ariaLabel="Close Application"
        maxWidthClass="max-w-sm"
        panelClassName="rounded-3xl"
      >
        {closeTarget && (
          <>
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-[#262626]">
              <h2 className="text-base font-bold text-slate-900">
                Close Application ({closeTarget.reg_no})
              </h2>
              <button
                type="button"
                onClick={() => setCloseTarget(null)}
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleCloseSubmit(e)}
              className="space-y-3.5 p-5"
            >
              <select
                value={closeForm.stage}
                onChange={(e) =>
                  setCloseForm((f) => ({
                    ...f,
                    stage: e.target.value as "rejected" | "cancelled",
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <textarea
                required
                rows={3}
                value={closeForm.notes}
                onChange={(e) =>
                  setCloseForm((f) => ({ ...f, notes: e.target.value }))
                }
                placeholder="Reason / remark..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setCloseTarget(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={savingClose}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {savingClose ? "Updating..." : "Confirm"}
                </button>
              </div>
            </form>
          </>
        )}
      </ModalPortal>

      {/* Printable Mini Receipt Modal (REGF / ADMF) */}
      <ModalPortal
        open={Boolean(receiptView)}
        onClose={() => setReceiptView(null)}
        ariaLabel="Admission Receipt"
        maxWidthClass="max-w-md"
        overlayClassName="print:bg-white print:p-0"
        panelClassName="print-paper rounded-2xl p-6 text-slate-900 shadow-2xl print:max-w-none print:border-0 print:shadow-none"
      >
        {receiptView && (
          <div style={{ backgroundColor: "#ffffff", color: "#0f172a" }}>
            <div className="border-b-2 border-slate-900 pb-3 text-center">
              <h2 className="text-base font-extrabold uppercase">
                {displaySchool}
              </h2>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {receiptView.type === "reg"
                  ? "Registration Fee Receipt"
                  : "Admission Fee Receipt"}
              </p>
            </div>
            <dl className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Receipt No:</dt>
                <dd className="font-mono font-bold">
                  {receiptView.type === "reg"
                    ? receiptView.app.reg_receipt_no ?? "—"
                    : receiptView.app.admission_receipt_no ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Application No:</dt>
                <dd className="font-mono font-bold">{receiptView.app.reg_no}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Date:</dt>
                <dd className="font-semibold">
                  {formatShortDate(receiptView.app.updated_at.slice(0, 10))}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Student Name:</dt>
                <dd className="font-bold">
                  {toTitleCase(receiptView.app.student_name)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Applying Class:</dt>
                <dd className="font-semibold">
                  {receiptView.app.applying_class_label ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Father&apos;s Name:</dt>
                <dd>{toTitleCase(receiptView.app.father_name) || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Payment Mode:</dt>
                <dd className="uppercase font-semibold">
                  {receiptView.app.payment_mode || "cash"}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-extrabold">
                <dt>Amount Paid:</dt>
                <dd className="font-mono">
                  {formatINR(
                    receiptView.type === "reg"
                      ? receiptView.app.reg_fee_amount
                      : receiptView.app.admission_fee_amount
                  )}
                </dd>
              </div>
            </dl>
            <div className="mt-8 flex justify-between text-[10px] font-semibold text-slate-600">
              <span>Parent Sign</span>
              <span>Authorized Signatory</span>
            </div>
            <div className="mt-5 flex gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] py-2 text-xs font-bold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setReceiptView(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
