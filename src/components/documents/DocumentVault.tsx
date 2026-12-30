"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Link as LinkIcon,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { SkeletonBar } from "@/components/ui/AsyncStates";
import { formatShortDate } from "@/components/super-admin/helpers";
import { DOCUMENT_CATEGORIES, type DocumentItem } from "@/types/sprint4b";

export function DocumentVault() {
  const { profile } = useSchoolContext();
  const canUpload =
    profile.role === "school_admin" ||
    profile.role === "staff" ||
    profile.role === "accountant";
  const isAdmin = profile.role === "school_admin";

  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<"file" | "link">("file");
  const [title, setTitle] = useState("");
  const [docCategory, setDocCategory] = useState("school_record");
  const [file, setFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const loadDocs = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (category !== "all") params.set("category", category);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/school/documents?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        documents?: DocumentItem[];
        error?: string;
      };
      if (!res.ok || !json.documents) {
        setError(json.error || "Failed to load documents.");
        return;
      }
      setDocs(json.documents);
    } finally {
      setIsLoading(false);
    }
  }, [category, search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadDocs(), 200);
    return () => window.clearTimeout(t);
  }, [loadDocs]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      let res: Response;
      if (mode === "file") {
        if (!file) {
          setError("Please select a PDF or image file.");
          setIsSaving(false);
          return;
        }
        const fd = new FormData();
        fd.append("title", title.trim());
        fd.append("category", docCategory);
        fd.append("notes", notes.trim());
        fd.append("file", file);
        res = await fetch("/api/school/documents", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/school/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            category: docCategory,
            file_url: externalUrl.trim(),
            notes: notes.trim(),
          }),
        });
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save document.");
        return;
      }
      setModalOpen(false);
      setTitle("");
      setFile(null);
      setExternalUrl("");
      setNotes("");
      setNotice("Document saved to vault.");
      await loadDocs();
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(doc: DocumentItem) {
    if (!window.confirm(`Delete "${doc.title}" permanently?`)) return;
    const res = await fetch(`/api/school/documents?id=${encodeURIComponent(doc.id)}`, {
      method: "DELETE",
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error || "Failed to delete document.");
      return;
    }
    setNotice("Document deleted.");
    await loadDocs();
  }

  const labelForCategory = (val: string) =>
    DOCUMENT_CATEGORIES.find((c) => c.value === val)?.label ?? val;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Document Vault
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Centralized cloud vault for affiliation letters, circulars, school
            records, student &amp; staff files.
          </p>
        </div>
        {canUpload && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-indigo-500 hover:to-violet-500"
          >
            <Plus className="h-4 w-4" /> Upload Document
          </button>
        )}
      </div>

      {/* Category Chips + Search */}
      <div className="erp-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              category === "all"
                ? "bg-[#0B1120] text-white"
                : "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100"
            }`}
          >
            All
          </button>
          {DOCUMENT_CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setCategory(c.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                category === c.value
                  ? "bg-[#0B1120] text-white"
                  : "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents..."
            className="w-52 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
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

      {/* Card Grid */}
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-start justify-between gap-2">
                <SkeletonBar className="h-9 w-9 rounded-lg" />
                <SkeletonBar className="h-5 w-20 rounded-full" />
              </div>
              <SkeletonBar className="mt-3 h-4 w-40" />
              <SkeletonBar className="mt-2 h-3 w-full" />
              <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
                <SkeletonBar className="h-3 w-28" />
                <SkeletonBar className="h-3 w-12" />
              </div>
            </div>
          ))}
        </div>
      ) : docs.length === 0 ? (
        <div className="erp-card flex flex-col items-center justify-center rounded-2xl py-16 text-center">
          <FolderOpen className="h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            No documents in this category yet
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="erp-card erp-card-interactive flex flex-col justify-between rounded-2xl p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200/70">
                    {doc.file_type === "LINK" ? (
                      <LinkIcon className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                    {labelForCategory(doc.category)}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-bold text-slate-900">
                  {doc.title}
                </h3>
                {doc.notes && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                    {doc.notes}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px]">
                <span className="tabular-nums text-slate-400">
                  {doc.file_type || "FILE"}
                  {doc.file_size_kb ? ` · ${doc.file_size_kb} KB` : ""} ·{" "}
                  {formatShortDate(doc.created_at)}
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={doc.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Open
                  </a>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(doc)}
                      className="text-slate-400 hover:text-rose-600"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                Add Document to Vault
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-3.5 p-5 text-xs"
            >
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setMode("file")}
                  className={`rounded-lg py-1.5 font-semibold ${
                    mode === "file" ? "bg-white shadow-xs" : "text-slate-600"
                  }`}
                >
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => setMode("link")}
                  className={`rounded-lg py-1.5 font-semibold ${
                    mode === "link" ? "bg-white shadow-xs" : "text-slate-600"
                  }`}
                >
                  External Link
                </button>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Document Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. CBSE Affiliation Letter 2026"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Category
                </label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                >
                  {DOCUMENT_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              {mode === "file" ? (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center hover:border-indigo-400">
                  <Upload className="h-6 w-6 text-indigo-500" />
                  <span className="mt-2 font-semibold text-slate-700">
                    {file ? file.name : "Click to choose PDF / PNG / JPG / WEBP"}
                  </span>
                  <span className="mt-0.5 text-[10px] text-slate-400">
                    Max 5 MB
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              ) : (
                <div>
                  <label className="mb-1 block font-semibold text-slate-600">
                    Document URL (https://...)
                  </label>
                  <input
                    type="url"
                    required
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block font-semibold text-slate-600">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1120] px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
