"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import {
  InlineErrorState,
  SkeletonBar,
  TableSkeletonRows,
} from "@/components/ui/AsyncStates";
import {
  copyToClipboard,
  generateStrongPassword,
} from "@/components/super-admin/helpers";
import type { TeacherDirectoryItem } from "@/types/academics";
import { TeacherAssignmentsDrawer } from "./TeacherAssignmentsDrawer";

interface CredentialsPopup {
  schoolCode: string;
  schoolName: string;
  fullName: string;
  email: string;
  password: string;
  heading: string;
}

export function TeachersView() {
  const { school, activeSessionId, activeSession, profile } =
    useSchoolContext();
  const isSchoolAdmin = profile.role === "school_admin";

  const [teachers, setTeachers] = useState<TeacherDirectoryItem[]>([]);
  const [sessionLabel, setSessionLabel] = useState<string | null>(
    activeSession?.name ?? null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherDirectoryItem | null>(null);
  const [empCode, setEmpCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [designation, setDesignation] = useState("Teacher");
  const [specialization, setSpecialization] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [createLogin, setCreateLogin] = useState(false);
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Create / Reset App Login modal
  const [loginTarget, setLoginTarget] = useState<TeacherDirectoryItem | null>(
    null
  );
  const [modalEmail, setModalEmail] = useState("");
  const [modalPassword, setModalPassword] = useState("");
  const [modalShowPw, setModalShowPw] = useState(true);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Credentials popup (WhatsApp share)
  const [credentialsPopup, setCredentialsPopup] =
    useState<CredentialsPopup | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Assignments Drawer
  const [assignTarget, setAssignTarget] =
    useState<TeacherDirectoryItem | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchTeachers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = activeSessionId
        ? `?sessionId=${encodeURIComponent(activeSessionId)}`
        : "";
      const res = await fetch(`/api/school/teachers${qs}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        teachers?: TeacherDirectoryItem[];
        activeSessionName?: string | null;
        error?: string;
      };
      if (!res.ok || !data.teachers) {
        setError(data.error || `Failed to load teachers (HTTP ${res.status}).`);
        return;
      }
      setTeachers(data.teachers);
      setSessionLabel(data.activeSessionName ?? activeSession?.name ?? null);
      setHasLoaded(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading teachers."
      );
    } finally {
      setIsLoading(false);
    }
  }, [activeSessionId, activeSession?.name]);

  useEffect(() => {
    void fetchTeachers();
  }, [fetchTeachers]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter((t) =>
      `${t.emp_code} ${t.full_name} ${t.email ?? ""} ${t.phone} ${
        t.designation
      } ${t.specialization ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [teachers, searchQuery]);

  function openCreate() {
    setEditing(null);
    setEmpCode("");
    setFullName("");
    setEmail("");
    setPhone("");
    setDesignation("Teacher");
    setSpecialization("");
    setJoiningDate("");
    setIsActive(true);
    setCreateLogin(false);
    setLoginPassword("");
    setShowPassword(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(item: TeacherDirectoryItem) {
    setEditing(item);
    setEmpCode(item.emp_code);
    setFullName(item.full_name);
    setEmail(item.email ?? "");
    setPhone(item.phone);
    setDesignation(item.designation);
    setSpecialization(item.specialization ?? "");
    setJoiningDate(item.joining_date ?? "");
    setIsActive(item.is_active);
    setCreateLogin(false);
    setLoginPassword("");
    setFormError(null);
    setModalOpen(true);
  }

  function openLoginModal(item: TeacherDirectoryItem) {
    setLoginTarget(item);
    setModalEmail(item.login_email ?? item.email ?? "");
    setModalPassword("");
    setModalShowPw(true);
    setLoginError(null);
  }

  async function handleSaveTeacher(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setIsSaving(true);
    try {
      const url = editing
        ? `/api/school/teachers/${editing.id}`
        : "/api/school/teachers";
      const method = editing ? "PATCH" : "POST";

      const payload: Record<string, unknown> = {
        emp_code: empCode.trim().toUpperCase(),
        full_name: fullName.trim(),
        email: email.trim().toLowerCase() || null,
        phone: phone.trim(),
        designation: designation.trim() || "Teacher",
        specialization: specialization.trim() || null,
        joining_date: joiningDate || null,
        is_active: isActive,
      };

      if (!editing && createLogin) {
        payload.create_login = true;
        payload.password = loginPassword;
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        loginCreated?: boolean;
        credentials?: {
          schoolCode: string;
          schoolName: string;
          fullName: string;
          email: string;
        };
      };

      if (!res.ok) {
        setFormError(
          data.error || `Failed to save teacher (HTTP ${res.status}).`
        );
        return;
      }

      setModalOpen(false);
      setNotice(
        editing
          ? `Updated ${fullName.trim()}.`
          : `Added teacher ${fullName.trim()}.`
      );

      if (data.loginCreated && data.credentials) {
        setCopiedCreds(false);
        setCredentialsPopup({
          ...data.credentials,
          password: loginPassword,
          heading: "Teacher App Login Created",
        });
      }

      await fetchTeachers();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Network error saving teacher."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleProvisionOrResetLogin(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    if (!loginTarget) return;
    setLoginError(null);
    setIsProvisioning(true);
    try {
      const res = await fetch(`/api/school/teachers/${loginTarget.id}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: modalEmail.trim().toLowerCase(),
          password: modalPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        mode?: "created" | "reset";
        credentials?: {
          schoolCode: string;
          schoolName: string;
          fullName: string;
          email: string;
        };
        error?: string;
      };
      if (!res.ok || !data.credentials) {
        setLoginError(
          data.error || `Failed to update login (HTTP ${res.status}).`
        );
        return;
      }
      setLoginTarget(null);
      setCopiedCreds(false);
      setCredentialsPopup({
        ...data.credentials,
        password: modalPassword,
        heading:
          data.mode === "reset"
            ? "Teacher Password Reset"
            : "Teacher App Login Created",
      });
      setNotice(
        data.mode === "reset"
          ? `Password reset for ${data.credentials.email}.`
          : `App login created for ${data.credentials.email}.`
      );
      await fetchTeachers();
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : "Network error updating login."
      );
    } finally {
      setIsProvisioning(false);
    }
  }

  async function handleDelete(item: TeacherDirectoryItem) {
    if (!window.confirm(`Delete teacher "${item.full_name}" (${item.emp_code})?`)) {
      return;
    }
    setError(null);
    setNotice(null);
    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/school/teachers/${item.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(
          data.error || `Failed to delete teacher (HTTP ${res.status}).`
        );
        return;
      }
      setNotice(`Deleted ${item.full_name}.`);
      await fetchTeachers();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error deleting teacher."
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCopyCredentials() {
    if (!credentialsPopup) return;
    const loginUrl = `${window.location.origin}/login`;
    const text = [
      `*${credentialsPopup.schoolName}* — Teacher App Login`,
      `School Code: *${credentialsPopup.schoolCode}*`,
      `Name: ${credentialsPopup.fullName}`,
      `Login URL: ${loginUrl}`,
      `Email: ${credentialsPopup.email}`,
      `Password: ${credentialsPopup.password}`,
      ``,
      `Please sign in and keep your credentials safe.`,
    ].join("\n");
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3.5 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Top Pinned Zone: Header + Search Toolbar */}
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] pb-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5] sm:text-2xl">
              Teachers &amp; Staff
            </h1>
            <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A1A1AA] sm:text-sm">
              Faculty directory, app login provisioning, and class/subject
              mappings for session{" "}
              <span className="font-semibold text-[#171717] dark:text-[#E5E5E5]">
                {sessionLabel ?? "Not set"}
              </span>
              .
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={fetchTeachers}
              disabled={isLoading}
              className="ui-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[#171717] shadow-[var(--shadow-card)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-muted)] disabled:opacity-60 dark:text-[#F5F5F5]"
            >
              <RefreshCw className={`h-3.5 w-3.5 stroke-[1.75] ${isLoading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            {isSchoolAdmin && (
              <button
                type="button"
                onClick={openCreate}
                className="nz-accent-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold shadow-[var(--shadow-card)]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[1.75]" />
                <span>Add Teacher</span>
              </button>
            )}
          </div>
        </div>

        {!isSchoolAdmin && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/25 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Read-only view. Only School Admin can manage teachers and logins.</span>
          </div>
        )}

        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/25 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{notice}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <InlineErrorState
            message={error}
            onRetry={() => void fetchTeachers()}
            retrying={isLoading}
            compact
          />
        )}

        <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] tabular-nums text-[#737373] dark:text-[#A1A1AA]">
            {!hasLoaded && isLoading ? (
              <SkeletonBar className="h-3.5 w-28 align-middle" />
            ) : !hasLoaded && error ? (
              "— staff members"
            ) : (
              `${filtered.length.toLocaleString("en-IN")} staff member${filtered.length === 1 ? "" : "s"}`
            )}
          </p>
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737373]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, emp code, phone, email..."
              className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] py-1.5 pl-8 pr-3 text-xs text-[#171717] placeholder-[#737373] focus:border-[#171717] focus:bg-[var(--surface)] focus:outline-none dark:text-[#F5F5F5]"
            />
          </div>
        </div>
      </div>

      {/* Scrollable Data Table Card */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <div className="sidebar-scroll h-full flex-1 overflow-auto">
          <table className="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="min-w-[210px] px-4 py-3">Teacher</th>
                <th className="min-w-[165px] whitespace-nowrap px-4 py-3">Contact</th>
                <th className="min-w-[220px] px-4 py-3">Assigned Classes / Subjects</th>
                <th className="w-[140px] whitespace-nowrap px-4 py-3">App Login</th>
                {isSchoolAdmin && (
                  <th className="sticky right-0 z-20 w-[236px] whitespace-nowrap border-l border-[var(--border)] bg-[#FAFAFA] px-4 py-3 text-right shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] dark:bg-[#171717]">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
              {!hasLoaded && isLoading ? (
                <TableSkeletonRows rows={8} cols={isSchoolAdmin ? 5 : 4} />
              ) : !hasLoaded && error ? (
                <tr>
                  <td
                    colSpan={isSchoolAdmin ? 5 : 4}
                    className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
                  >
                    Unable to load teachers. Use Retry above to try again.
                  </td>
                </tr>
              ) : hasLoaded && !isLoading && !error && filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={isSchoolAdmin ? 5 : 4}
                    className="px-6 py-12 text-center text-sm text-[#737373] dark:text-[#A1A1AA]"
                  >
                    {teachers.length === 0
                      ? "No teachers added yet. Click Add Teacher or import them in Bulk Data Import."
                      : "No teachers match your search."}
                  </td>
                </tr>
              ) : (
                filtered.map((teacher) => (
                  <tr
                    key={teacher.id}
                    className="hover:bg-[var(--surface-muted)] lg:divide-x lg:divide-[var(--border)]/60"
                  >
                    <td className="max-w-[260px] px-4 py-3 align-top">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-indigo-200/80 bg-indigo-100 text-xs font-bold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300">
                          {teacher.photo_url ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={teacher.photo_url}
                              alt={teacher.full_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            (teacher.full_name || "T")
                              .trim()
                              .slice(0, 1)
                              .toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            title={teacher.full_name}
                            className="truncate font-semibold text-[#171717] dark:text-[#F5F5F5]"
                          >
                            {teacher.full_name}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-[var(--border)] bg-[#171717] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white dark:bg-[#262626] dark:text-[#F5F5F5]">
                              {teacher.emp_code}
                            </span>
                            <span className="truncate text-[11px] text-[#737373] dark:text-[#A1A1AA]">
                              {teacher.designation}
                            </span>
                            {!teacher.is_active && (
                              <span className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[#737373] dark:text-[#A1A1AA]">
                                Inactive
                              </span>
                            )}
                          </div>
                          {teacher.specialization && (
                            <p className="mt-0.5 truncate text-[10px] text-[#737373] dark:text-[#71717A]">
                              {teacher.specialization}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 align-top">
                      <p className="font-mono font-medium tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                        {teacher.phone}
                      </p>
                      {teacher.email && (
                        <p
                          title={teacher.email}
                          className="mt-0.5 max-w-[200px] truncate text-[11px] text-[#737373] dark:text-[#A1A1AA]"
                        >
                          {teacher.email}
                        </p>
                      )}
                    </td>

                    <td className="max-w-xs px-4 py-3 align-top">
                      {teacher.assignments.length === 0 ? (
                        <span className="text-[11px] italic text-[#737373] dark:text-[#71717A]">
                          Not assigned
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {teacher.assignments.map((a) => (
                            <span
                              key={a.id}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                                a.is_class_teacher
                                  ? "border-amber-200 bg-amber-500/10 text-amber-800 dark:border-amber-500/25 dark:text-amber-400"
                                  : "border-[var(--border)] bg-[var(--surface-muted)] text-[#52525B] dark:text-[#D4D4D8]"
                              }`}
                            >
                              {a.is_class_teacher && (
                                <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                              )}
                              <span>
                                {a.class_name}-{a.class_section}
                                {a.subject_code
                                  ? ` · ${a.subject_code}`
                                  : a.subject_name
                                    ? ` · ${a.subject_name}`
                                    : ""}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 align-top">
                      {teacher.has_login ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-[10px] font-semibold text-[#737373] dark:text-[#A1A1AA]">
                          No Login
                        </span>
                      )}
                    </td>

                    {isSchoolAdmin && (
                      <td className="sticky right-0 z-10 whitespace-nowrap border-l border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-right align-top shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                        <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAssignTarget(teacher)}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[var(--surface-muted)] dark:text-[#F5F5F5]"
                          >
                            <Layers className="h-3 w-3 stroke-[1.75]" />
                            <span>Assign</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openLoginModal(teacher)}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:border-emerald-500/25 dark:text-emerald-400"
                          >
                            <KeyRound className="h-3 w-3 stroke-[1.75]" />
                            <span>
                              {teacher.has_login ? "Reset" : "Login"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openEdit(teacher)}
                            title="Edit teacher"
                            className="inline-flex items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[#52525B] hover:bg-[var(--surface-muted)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                          >
                            <Pencil className="h-3 w-3 stroke-[1.75]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDelete(teacher)}
                            disabled={deletingId === teacher.id}
                            title="Delete teacher"
                            className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-500/10 p-1.5 text-rose-700 hover:bg-rose-500/20 disabled:opacity-60 dark:border-rose-500/25 dark:text-rose-400"
                          >
                            {deletingId === teacher.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3 stroke-[1.75]" />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Teacher Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <h2 className="text-base font-semibold">
                {editing ? "Edit Teacher" : "Add New Teacher"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveTeacher}
              className="space-y-4 overflow-y-auto p-6"
            >
              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Employee Code *
                  </label>
                  <input
                    required
                    value={empCode}
                    onChange={(e) => setEmpCode(e.target.value.toUpperCase())}
                    placeholder="TCH001"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Mobile Number (10-digit) *
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Full Name *
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Priya Verma"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Email {createLogin && !editing ? "*" : ""}
                  </label>
                  <input
                    type="email"
                    required={!editing && createLogin}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="priya@school.edu.in"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Designation
                  </label>
                  <input
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="TGT Science"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Specialization
                  </label>
                  <input
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="Mathematics"
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                />
                <span>Active Staff Member</span>
              </label>

              {!editing && (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-indigo-900">
                    <input
                      type="checkbox"
                      checked={createLogin}
                      onChange={(e) => setCreateLogin(e.target.checked)}
                      className="h-4 w-4 rounded border-indigo-300 text-indigo-600"
                    />
                    <span>Create Teacher App Login (Supabase Auth)</span>
                  </label>

                  {createLogin && (
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="text-xs font-medium text-slate-700">
                          Temporary Password *
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginPassword(generateStrongPassword(10));
                            setShowPassword(true);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                        >
                          <Sparkles className="h-3 w-3" />
                          Generate
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={8}
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-10 font-mono text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
                >
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{editing ? "Save Changes" : "Add Teacher"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Reset App Login Modal */}
      {loginTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
              <div>
                <h2 className="text-base font-semibold">
                  {loginTarget.has_login
                    ? "Reset App Login Password"
                    : "Create Teacher App Login"}
                </h2>
                <p className="text-xs text-slate-300">
                  {loginTarget.full_name} ({loginTarget.emp_code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoginTarget(null)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleProvisionOrResetLogin}
              className="space-y-4 p-6"
            >
              {loginError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Login Email *
                </label>
                <input
                  type="email"
                  required
                  value={modalEmail}
                  disabled={loginTarget.has_login}
                  onChange={(e) => setModalEmail(e.target.value)}
                  placeholder="teacher@school.edu.in"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    {loginTarget.has_login ? "New Password *" : "Password *"}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setModalPassword(generateStrongPassword(10));
                      setModalShowPw(true);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"
                  >
                    <Sparkles className="h-3 w-3" />
                    Generate Strong Password
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={modalShowPw ? "text" : "password"}
                    required
                    minLength={8}
                    value={modalPassword}
                    onChange={(e) => setModalPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="block w-full rounded-lg border border-slate-300 py-2 pl-3 pr-10 font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setModalShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  >
                    {modalShowPw ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setLoginTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProvisioning}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-70"
                >
                  {isProvisioning && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>
                    {loginTarget.has_login ? "Reset Password" : "Create Login"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp Credentials Popup */}
      {credentialsPopup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-emerald-700 px-6 py-4 text-white">
              <h2 className="text-base font-semibold">
                {credentialsPopup.heading}
              </h2>
              <button
                type="button"
                onClick={() => setCredentialsPopup(null)}
                className="rounded-lg p-1 text-emerald-100 hover:bg-emerald-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-6">
              <dl className="space-y-2.5 text-sm">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">School Code</dt>
                  <dd className="mt-0.5 font-mono font-bold text-slate-900">
                    {credentialsPopup.schoolCode || school.school_code}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">Email</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {credentialsPopup.email}
                  </dd>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <dt className="text-xs text-amber-800">
                    Password (shown once)
                  </dt>
                  <dd className="mt-0.5 select-all font-mono text-base font-bold text-slate-900">
                    {credentialsPopup.password}
                  </dd>
                </div>
              </dl>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyCredentials}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  {copiedCreds ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Copied for WhatsApp!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copy for WhatsApp</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setCredentialsPopup(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assignments Drawer */}
      <TeacherAssignmentsDrawer
        teacher={assignTarget}
        activeSessionId={activeSessionId}
        activeSessionName={sessionLabel}
        onClose={() => setAssignTarget(null)}
        onChanged={fetchTeachers}
      />
    </div>
  );
}
