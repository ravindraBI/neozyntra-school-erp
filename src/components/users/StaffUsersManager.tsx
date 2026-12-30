"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { TableSkeletonRows } from "@/components/ui/AsyncStates";
import { getRoleBadgeClasses } from "@/lib/auth/rbac";
import { formatRoleLabel, STAFF_CREATABLE_ROLES, STAFF_EDITABLE_ROLES, type UserRole } from "@/types/auth";

interface StaffUserItem {
  id: string;
  school_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  emp_code: string | null;
  designation: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface StaffUsersResponse {
  users: StaffUserItem[];
  teachersCount: number;
  teachersWithLoginCount: number;
}

export function StaffUsersManager() {
  const { profile } = useSchoolContext();
  const isAdmin = profile.role === "school_admin";

  const { data, error, isLoading, mutate } = useSWR<StaffUsersResponse>(
    isAdmin ? "/api/school/users" : null
  );

  const [roleFilter, setRoleFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add Staff modal
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    role: "clerk",
    full_name: "",
    email: "",
    password: "",
    phone: "",
    designation: "",
  });
  const [savingAdd, setSavingAdd] = useState(false);
  const [addErr, setAddErr] = useState<string | null>(null);

  // Edit Staff modal
  const [editUser, setEditUser] = useState<StaffUserItem | null>(null);
  const [editForm, setEditForm] = useState({
    role: "clerk",
    full_name: "",
    phone: "",
    designation: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);

  // Reset Password modal
  const [resetUser, setResetUser] = useState<StaffUserItem | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [savingReset, setSavingReset] = useState(false);
  const [resetErr, setResetErr] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);

  const users = useMemo(() => data?.users ?? [], [data?.users]);

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: users.length,
      school_admin: 0,
      supervisor: 0,
      clerk: 0,
      accountant: 0,
    };
    for (const u of users) {
      counts[u.role] = (counts[u.role] ?? 0) + 1;
    }
    return counts;
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (q) {
        const hay = `${u.full_name} ${u.email} ${u.phone ?? ""} ${u.designation ?? ""} ${u.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, roleFilter, search]);

  if (!isAdmin) {
    return (
      <div className="erp-card mx-auto max-w-xl rounded-3xl p-8 text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-lg font-bold text-slate-900">Restricted Area</h1>
        <p className="mt-1 text-sm text-slate-500">
          Only School Admin accounts can manage staff users and role permissions.
        </p>
      </div>
    );
  }

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAddErr(null);
    setSavingAdd(true);
    try {
      const res = await fetch("/api/school/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(addForm),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        user?: StaffUserItem;
      };
      if (!res.ok) {
        setAddErr(json.error || "Failed to create staff user.");
        return;
      }
      setAddOpen(false);
      setAddForm({
        role: "clerk",
        full_name: "",
        email: "",
        password: "",
        phone: "",
        designation: "",
      });
      setToast(`Created ${json.user?.full_name ?? "staff account"} (${json.user?.role ?? ""}).`);
      await mutate();
    } finally {
      setSavingAdd(false);
    }
  }

  function openEdit(u: StaffUserItem) {
    setEditUser(u);
    setEditForm({
      role: u.role,
      full_name: u.full_name,
      phone: u.phone ?? "",
      designation: u.designation ?? "",
    });
    setEditErr(null);
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setEditErr(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/school/users/${editUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditErr(json.error || "Failed to update staff user.");
        return;
      }
      setEditUser(null);
      setToast(`Updated ${editForm.full_name}.`);
      await mutate();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resetUser) return;
    setResetErr(null);
    setSavingReset(true);
    try {
      const res = await fetch(`/api/school/users/${resetUser.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: resetPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setResetErr(json.error || "Failed to reset password.");
        return;
      }
      const name = resetUser.full_name;
      setResetUser(null);
      setResetPassword("");
      setToast(`Password reset for ${name}.`);
    } finally {
      setSavingReset(false);
    }
  }

  async function handleToggleActive(u: StaffUserItem) {
    setActionError(null);
    setTogglingId(u.id);
    try {
      const res = await fetch(`/api/school/users/${u.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setActionError(json.error || "Failed to update user status.");
        return;
      }
      setToast(`${u.full_name} ${u.is_active ? "deactivated" : "activated"}.`);
      await mutate();
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Staff &amp; Roles Manager
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage Clerk, Supervisor, Accountant, and Admin login accounts with
            role-scoped permissions and audit logging.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/teachers"
            className="erp-card inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Users className="h-4 w-4 text-amber-500" />
            <span>
              Teachers ({data?.teachersWithLoginCount ?? 0}/{data?.teachersCount ?? 0} logins)
            </span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setAddErr(null);
              setAddOpen(true);
            }}
            className="nz-accent-btn inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold shadow-md shadow-indigo-500/25"
          >
            <Plus className="h-4 w-4" />
            <span>Add Staff User</span>
          </button>
        </div>
      </div>

      {/* Role Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "all", label: "All Staff" },
            { id: "school_admin", label: "Admin" },
            { id: "supervisor", label: "Supervisor" },
            { id: "clerk", label: "Clerk" },
            { id: "accountant", label: "Accountant" },
          ] as const
        ).map((pill) => {
          const active = roleFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setRoleFilter(pill.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                active
                  ? "bg-[#0F172A] text-white shadow-xs dark:bg-indigo-600"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {roleCounts[pill.id] ?? 0}
              </span>
            </button>
          );
        })}

        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, role..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2 pl-10 pr-3 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
          />
        </div>
      </div>

      {/* Notifications */}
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
          <span>{actionError || (error instanceof Error ? error.message : "Failed to load users.")}</span>
        </div>
      )}

      {/* Role Reference Strip */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        <div className="erp-card rounded-2xl p-3.5">
          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${getRoleBadgeClasses("supervisor")}`}>
            Supervisor
          </span>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Academic &amp; Daily Ops: Timetable, Substitutes, Attendance, Exams, Diary, Student Life, Notices, Reports. No fees/settings/deletions.
          </p>
        </div>
        <div className="erp-card rounded-2xl p-3.5">
          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${getRoleBadgeClasses("clerk")}`}>
            Clerk
          </span>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Front Office: Admissions, Students (Aadhaar, Bank &amp; Medical masked server-side), TC drafts, ID Cards, Notices, Documents.
          </p>
        </div>
        <div className="erp-card rounded-2xl p-3.5">
          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${getRoleBadgeClasses("accountant")}`}>
            Accountant
          </span>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Finance: Fee Collection, Family Ledger, Receipts, Refunds, Daily Accounts Cashbook, Financial Reports.
          </p>
        </div>
      </div>

      {/* Users Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <div className="sidebar-scroll overflow-auto">
          <table className="w-full min-w-[700px] divide-y divide-[var(--border)] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-[0.05em] text-[#52525B] shadow-[0_1px_0_var(--border)] dark:bg-[#171717] dark:text-[#A1A1AA]">
              <tr className="lg:divide-x lg:divide-[var(--border)]/60">
                <th className="px-4 py-3">Staff Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {isLoading && !data ? (
                  <TableSkeletonRows rows={6} cols={6} />
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-16 text-center text-sm text-[#737373] dark:text-[#A1A1AA]">
                      No matching staff users found.
                    </td>
                  </tr>
                ) : (
                filtered.map((u) => {
                  const isSelf = u.id === profile.id;
                  return (
                    <tr key={u.id} className="transition hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-slate-900">
                          {u.full_name}{" "}
                          {isSelf && (
                            <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getRoleBadgeClasses(
                            u.role
                          )}`}
                        >
                          {formatRoleLabel(u.role as UserRole)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {u.designation || "—"}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600">
                        {u.phone ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-slate-400" />
                            {u.phone}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {u.is_active ? "Active" : "Deactivated"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetUser(u);
                              setResetPassword("");
                              setResetErr(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <KeyRound className="h-3 w-3" />
                            Reset Pwd
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={togglingId === u.id}
                              onClick={() => void handleToggleActive(u)}
                              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                                u.is_active
                                  ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              }`}
                            >
                              {u.is_active ? (
                                <>
                                  <UserX className="h-3 w-3" />
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3 w-3" />
                                  Activate
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
        </div>
      </div>

      {/* Add Staff User Modal */}
      {addOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Add Staff User</h2>
                <p className="text-xs text-slate-500">
                  Provision login access for Clerk, Supervisor, or Accountant.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAddSubmit(e)} className="space-y-3.5 p-5">
              {addErr && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {addErr}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Role *</label>
                <select
                  value={addForm.role}
                  onChange={(e) => setAddForm((f) => ({ ...f, role: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {STAFF_CREATABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {formatRoleLabel(r)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Full Name *</label>
                <input
                  required
                  value={addForm.full_name}
                  onChange={(e) => setAddForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Rajesh Verma"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Email *</label>
                <input
                  required
                  type="email"
                  value={addForm.email}
                  onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="clerk@school.in"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Temporary Password *</label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={addForm.password}
                  onChange={(e) => setAddForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Min 8 characters"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Phone</label>
                  <input
                    value={addForm.phone}
                    onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="9876543210"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Designation</label>
                  <input
                    value={addForm.designation}
                    onChange={(e) => setAddForm((f) => ({ ...f, designation: e.target.value }))}
                    placeholder="Office Clerk"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdd}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60"
                >
                  {savingAdd && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Create Staff User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Modal */}
      {editUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">Edit Staff Details</h2>
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleEditSubmit(e)} className="space-y-3.5 p-5">
              {editErr && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {editErr}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Role</label>
                <select
                  value={editForm.role}
                  disabled={editUser.id === profile.id}
                  onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60"
                >
                  {STAFF_EDITABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {formatRoleLabel(r)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Full Name</label>
                <input
                  required
                  value={editForm.full_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Phone</label>
                  <input
                    value={editForm.phone}
                    onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Designation</label>
                  <input
                    value={editForm.designation}
                    onChange={(e) => setEditForm((f) => ({ ...f, designation: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditUser(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Reset Password</h2>
                <p className="text-xs text-slate-500">{resetUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-3.5 p-5">
              {resetErr && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {resetErr}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  New Password *
                </label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReset}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60"
                >
                  {savingReset && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
