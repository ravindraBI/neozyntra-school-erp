"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Loader2,
  Printer,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { listOfflineClasses, listOfflineStudents } from "@/lib/offline/localDb";
import {
  DEFAULT_ID_CARD_CONFIG,
  type IdCardConfig,
  type IdCardPerson,
} from "@/types/sprint4b";
import type { IdCardBatchResponse } from "@/lib/id-cards/batch";
import { IdCardRenderer } from "./IdCardRenderer";

const PRINT_BATCH_SIZE = 100;
const FETCH_BATCH_SIZE = 100;
const JOB_KEY_PREFIX = "id_print_job_";
const IMAGE_DECODE_TIMEOUT_MS = 8000;
const QR_READY_TIMEOUT_MS = 3000;

interface PrintableIdCardsViewProps {
  type: "student" | "teacher";
  scope?: string;
  classId?: string;
  jobKey?: string;
  sessionId?: string;
}

interface ClassOption {
  id: string;
  name: string;
  section: string;
}

interface LoadProgress {
  loaded: number;
  total: number | null;
}

interface ImageAuditReport {
  checked: number;
  total: number;
  failedPhotoCodes: string[];
  failedAssetCount: number;
  failedQrCount: number;
}

function readJobIdsFromSessionStorage(jobKey: string): string[] | null {
  if (!jobKey || !jobKey.startsWith(JOB_KEY_PREFIX)) return null;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(jobKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (id): id is string => typeof id === "string" && id.trim().length > 0
    );
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out`));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function decodeImageSafely(img: HTMLImageElement): Promise<boolean> {
  try {
    if (!img.complete) {
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          const onLoad = () => {
            cleanup();
            resolve();
          };
          const onError = () => {
            cleanup();
            reject(new Error("Image load failed"));
          };
          const cleanup = () => {
            img.removeEventListener("load", onLoad);
            img.removeEventListener("error", onError);
          };
          img.addEventListener("load", onLoad);
          img.addEventListener("error", onError);
        }),
        IMAGE_DECODE_TIMEOUT_MS,
        "image load"
      );
    }
    if (img.naturalWidth === 0) return false;
    if (typeof img.decode === "function") {
      await withTimeout(img.decode(), IMAGE_DECODE_TIMEOUT_MS, "image decode");
    }
    return img.naturalWidth > 0;
  } catch {
    return false;
  }
}

export function PrintableIdCardsView({
  type,
  scope = "",
  classId = "",
  jobKey = "",
  sessionId = "",
}: PrintableIdCardsViewProps) {
  const { school, activeSession, activeSessionId } = useSchoolContext();

  const [config, setConfig] = useState<IdCardConfig | null>(null);
  const [schoolCode, setSchoolCode] = useState(school.school_code || "");
  const [people, setPeople] = useState<IdCardPerson[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [usedOfflineCache, setUsedOfflineCache] = useState(false);

  const [activeClassFilter, setActiveClassFilter] = useState<string>("all");
  const [printMode, setPrintMode] = useState<"batch" | "all">("batch");
  const [activeBatchIndex, setActiveBatchIndex] = useState<number>(0);

  const [isLoading, setIsLoading] = useState(true);
  const [progress, setProgress] = useState<LoadProgress>({
    loaded: 0,
    total: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  const [decodeProgress, setDecodeProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [imageAudit, setImageAudit] = useState<ImageAuditReport | null>(null);

  const sheetsRef = useRef<HTMLDivElement | null>(null);
  const effectiveSessionId = sessionId || activeSessionId || "";

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    function buildFallbackConfig(): IdCardConfig {
      return {
        ...DEFAULT_ID_CARD_CONFIG,
        schoolName: school.name || "School Name",
        academicSession: activeSession?.name ?? "2026-2027",
        logoUrl: school.logo_url ?? "",
        address: school.address ?? "",
        phone: school.phone ?? "",
      };
    }

    async function loadOfflineStudents(filterIdSet: Set<string> | null) {
      if (!school.id) {
        throw new Error(
          "Unable to load cached ID cards offline because no school is cached on this device."
        );
      }
      const [cachedStudents, cachedClasses] = await Promise.all([
        listOfflineStudents(school.id, {
          status: "active",
          ...(classId && classId !== "all" ? { classId } : {}),
        }),
        listOfflineClasses(school.id, false),
      ]);

      const classMap = new Map(cachedClasses.map((c) => [c.id, c]));
      const mapped: IdCardPerson[] = cachedStudents
        .filter((s) => !filterIdSet || filterIdSet.has(s.id))
        .map((s) => {
          const item = s.data;
          const cls = s.class_id ? classMap.get(s.class_id) : undefined;
          return {
            id: s.id,
            type: "student" as const,
            code: s.admission_no,
            scholarNo: s.scholar_no,
            name: s.full_name,
            subtitle: cls
              ? `${cls.name} - ${cls.section}`
              : item?.class_name
                ? `${item.class_name}${item.class_section ? ` - ${item.class_section}` : ""}`
                : "—",
            fatherName: s.father_name,
            dob: item?.dob ?? null,
            phone: s.phone,
            bloodGroup: item?.blood_group ?? null,
            address: item?.address ?? null,
            photoUrl: item?.photo_url ?? null,
            classId: s.class_id,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      return {
        people: mapped,
        classes: cachedClasses.map((c) => ({
          id: c.id,
          name: c.name,
          section: c.section,
        })),
      };
    }

    async function load() {
      setIsLoading(true);
      setError(null);
      setImageAudit(null);
      setUsedOfflineCache(false);
      setActiveClassFilter("all");
      setActiveBatchIndex(0);
      setProgress({ loaded: 0, total: null });

      let jobIds: string[] | null = null;
      if (jobKey) {
        jobIds = readJobIdsFromSessionStorage(jobKey);
        if (!jobIds || jobIds.length === 0) {
          if (!cancelled) {
            setError(
              "The custom print selection was not found or expired in this browser tab. Please return to ID cards and select the records again."
            );
            setIsLoading(false);
          }
          return;
        }
        setProgress({ loaded: 0, total: jobIds.length });
      }

      const tryOfflineFallback = async () => {
        if (type !== "student") {
          if (!cancelled) {
            setError(
              "Staff ID cards require an internet connection to load. Please reconnect and try again."
            );
          }
          return;
        }
        try {
          const filterIdSet = jobIds ? new Set(jobIds) : null;
          const offlineData = await loadOfflineStudents(filterIdSet);
          if (!cancelled) {
            setConfig(buildFallbackConfig());
            setSchoolCode(school.school_code || "");
            setPeople(offlineData.people);
            setClasses(offlineData.classes);
            setProgress({
              loaded: offlineData.people.length,
              total: offlineData.people.length,
            });
            setUsedOfflineCache(true);
          }
        } catch (offlineErr) {
          if (!cancelled) {
            setError(
              offlineErr instanceof Error
                ? offlineErr.message
                : "Failed to load ID cards offline."
            );
          }
        }
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await tryOfflineFallback();
        if (!cancelled) setIsLoading(false);
        return;
      }

      try {
        const cfgPromise = fetch("/api/school/id-cards/config", {
          cache: "no-store",
          signal: controller.signal,
        })
          .then(async (res) => {
            if (!res.ok) return null;
            return (await res.json().catch(() => null)) as {
              config?: IdCardConfig;
              schoolCode?: string;
            } | null;
          })
          .catch(() => null);

        const collected: IdCardPerson[] = [];
        const seenIds = new Set<string>();
        let loadedClasses: ClassOption[] = [];

        if (jobIds) {
          for (let i = 0; i < jobIds.length; i += FETCH_BATCH_SIZE) {
            if (cancelled) return;
            const chunk = jobIds.slice(i, i + FETCH_BATCH_SIZE);
            const res = await fetch("/api/school/id-cards/people/batch", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              cache: "no-store",
              signal: controller.signal,
              body: JSON.stringify({
                type,
                sessionId:
                  type === "student" ? effectiveSessionId || undefined : undefined,
                ids: chunk,
                offset: 0,
                limit: chunk.length,
              }),
            });

            if (res.status === 503) {
              await tryOfflineFallback();
              return;
            }
            const json = (await res.json().catch(() => ({}))) as Partial<
              IdCardBatchResponse & { error?: string }
            >;
            if (!res.ok || !Array.isArray(json.people)) {
              if (!cancelled) {
                setError(json.error || "Failed to load ID cards for printing.");
              }
              return;
            }

            if (json.classes && json.classes.length > 0) {
              loadedClasses = json.classes;
            }
            for (const person of json.people) {
              if (seenIds.has(person.id)) continue;
              seenIds.add(person.id);
              collected.push(person);
            }
            if (!cancelled) {
              setProgress({
                loaded: Math.min(i + chunk.length, jobIds.length),
                total: jobIds.length,
              });
            }
          }
        } else {
          let offset = 0;
          let expectedTotal: number | null = null;
          while (true) {
            if (cancelled) return;
            const res = await fetch("/api/school/id-cards/people/batch", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              cache: "no-store",
              signal: controller.signal,
              body: JSON.stringify({
                type,
                sessionId:
                  type === "student" ? effectiveSessionId || undefined : undefined,
                classId:
                  type === "student" && classId && classId !== "all"
                    ? classId
                    : undefined,
                offset,
                limit: FETCH_BATCH_SIZE,
              }),
            });

            if (res.status === 503) {
              await tryOfflineFallback();
              return;
            }
            const json = (await res.json().catch(() => ({}))) as Partial<
              IdCardBatchResponse & { error?: string }
            >;
            if (!res.ok || !Array.isArray(json.people)) {
              if (!cancelled) {
                setError(json.error || "Failed to load ID cards for printing.");
              }
              return;
            }

            if (json.classes && json.classes.length > 0) {
              loadedClasses = json.classes;
            }
            if (typeof json.total === "number") {
              expectedTotal = json.total;
            }
            for (const person of json.people) {
              if (seenIds.has(person.id)) continue;
              seenIds.add(person.id);
              collected.push(person);
            }

            if (!cancelled) {
              setProgress({
                loaded: collected.length,
                total: expectedTotal,
              });
            }

            offset += json.people.length;
            if (!json.hasMore || json.people.length === 0) break;
          }
        }

        const cfgJson = await cfgPromise;
        const nextConfig = cfgJson?.config ?? buildFallbackConfig();
        const nextSchoolCode = cfgJson?.schoolCode ?? school.school_code ?? "";

        if (!cancelled) {
          setConfig(nextConfig);
          setSchoolCode(nextSchoolCode);
          setPeople(collected);
          setClasses(loadedClasses);
          setPrintMode(collected.length > PRINT_BATCH_SIZE ? "batch" : "all");
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        await tryOfflineFallback();
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    type,
    scope,
    classId,
    jobKey,
    effectiveSessionId,
    school.id,
    school.name,
    school.school_code,
    school.logo_url,
    school.address,
    school.phone,
    activeSession?.name,
    reloadToken,
  ]);

  const classCounts = useMemo(() => {
    if (type !== "student") return [];
    const countMap = new Map<string, number>();
    for (const p of people) {
      if (!p.classId) continue;
      countMap.set(p.classId, (countMap.get(p.classId) ?? 0) + 1);
    }
    const labelMap = new Map(
      classes.map((c) => [c.id, `${c.name} - ${c.section}`])
    );
    return Array.from(countMap.entries())
      .map(([id, count]) => ({
        id,
        label:
          labelMap.get(id) ??
          people.find((p) => p.classId === id)?.subtitle ??
          "Class",
        count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [type, people, classes]);

  const activePeople = useMemo(() => {
    if (type !== "student" || activeClassFilter === "all") return people;
    return people.filter((p) => p.classId === activeClassFilter);
  }, [type, people, activeClassFilter]);

  const totalBatches = Math.max(
    1,
    Math.ceil(activePeople.length / PRINT_BATCH_SIZE)
  );
  const safeBatchIndex = Math.min(activeBatchIndex, totalBatches - 1);
  const useChunking =
    printMode === "batch" && activePeople.length > PRINT_BATCH_SIZE;
  const batchStart = useChunking ? safeBatchIndex * PRINT_BATCH_SIZE : 0;
  const batchEnd = useChunking
    ? Math.min(batchStart + PRINT_BATCH_SIZE, activePeople.length)
    : activePeople.length;

  const renderedPeople = useMemo(
    () => activePeople.slice(batchStart, batchEnd),
    [activePeople, batchStart, batchEnd]
  );

  const missingPhotoCount = useMemo(
    () =>
      renderedPeople.filter((p) => !p.photoUrl || p.photoUrl.trim().length === 0)
        .length,
    [renderedPeople]
  );

  useEffect(() => {
    setImageAudit(null);
  }, [activeClassFilter, activeBatchIndex, printMode]);

  const handlePrepareAndPrint = useCallback(
    async (forcePrintOnError = false) => {
      if (renderedPeople.length === 0) return;

      if (forcePrintOnError) {
        window.print();
        return;
      }

      const container = sheetsRef.current;
      if (!container) {
        window.print();
        return;
      }

      setIsPreparingPrint(true);
      setImageAudit(null);
      setDecodeProgress({ done: 0, total: 0 });

      try {
        // Wait for async QR code data URLs to mount as <img> tags.
        if (config?.showQr) {
          const deadline = Date.now() + QR_READY_TIMEOUT_MS;
          while (Date.now() < deadline) {
            const qrImgs = container.querySelectorAll('img[data-id-qr="true"]');
            if (qrImgs.length >= renderedPeople.length) break;
            await new Promise((r) => window.setTimeout(r, 80));
          }
        }

        const imgs = Array.from(container.querySelectorAll("img"));
        const total = imgs.length;
        setDecodeProgress({ done: 0, total });

        const failedPhotoCodes: string[] = [];
        let failedAssetCount = 0;
        let failedQrCount = 0;
        let done = 0;

        // Decode in small concurrent groups to avoid spiking memory on low-RAM laptops.
        const CONCURRENCY = 8;
        for (let i = 0; i < imgs.length; i += CONCURRENCY) {
          const slice = imgs.slice(i, i + CONCURRENCY);
          await Promise.all(
            slice.map(async (img) => {
              const ok = await decodeImageSafely(img);
              if (!ok) {
                if (img.dataset.idPhoto === "true") {
                  failedPhotoCodes.push(img.dataset.personCode || "unknown");
                } else if (img.dataset.idQr === "true") {
                  failedQrCount += 1;
                } else {
                  failedAssetCount += 1;
                }
              }
              done += 1;
              setDecodeProgress({ done, total });
            })
          );
        }

        const expectedQr = config?.showQr ? renderedPeople.length : 0;
        const mountedQr = container.querySelectorAll('img[data-id-qr="true"]').length;
        if (expectedQr > mountedQr) {
          failedQrCount += expectedQr - mountedQr;
        }

        const report: ImageAuditReport = {
          checked: done,
          total,
          failedPhotoCodes,
          failedAssetCount,
          failedQrCount,
        };
        setImageAudit(report);

        if (
          failedPhotoCodes.length > 0 ||
          failedAssetCount > 0 ||
          failedQrCount > 0
        ) {
          // Pause so clerk sees exactly which photos/QR failed before printing cardstock.
          return;
        }

        window.print();
      } finally {
        setIsPreparingPrint(false);
        setDecodeProgress(null);
      }
    },
    [renderedPeople.length, config?.showQr]
  );

  if (isLoading) {
    const pct =
      progress.total && progress.total > 0
        ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
        : null;
    return (
      <div className="mx-auto max-w-[210mm] space-y-5 py-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <div>
              <p className="text-sm font-semibold text-slate-900 tabular-nums">
                {progress.total !== null
                  ? `Loaded ${progress.loaded.toLocaleString("en-IN")} / ${progress.total.toLocaleString("en-IN")}`
                  : progress.loaded > 0
                    ? `Loaded ${progress.loaded.toLocaleString("en-IN")} cards...`
                    : "Preparing ID card sheets..."}
              </p>
              <p className="text-xs text-slate-500">
                Fetching records in batches of {FETCH_BATCH_SIZE} to stay fast and reliable.
              </p>
            </div>
          </div>
          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            {pct !== null ? (
              <div
                className="h-full rounded-full bg-indigo-600 transition-[width] duration-150"
                style={{ width: `${pct}%` }}
              />
            ) : (
              <div className="h-full w-1/3 animate-pulse rounded-full bg-indigo-500/70" />
            )}
          </div>
        </div>

        {/* Layout-matched A4 skeleton preview */}
        <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              aria-hidden="true"
              className="h-[186px] animate-pulse rounded-lg border border-slate-200 bg-slate-50 p-3"
            >
              <div className="h-8 w-full rounded bg-slate-200/80" />
              <div className="mt-3 flex gap-3">
                <div className="h-16 w-12 rounded bg-slate-200/80" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-3/4 rounded bg-slate-200/80" />
                  <div className="h-3 w-1/2 rounded bg-slate-200/70" />
                  <div className="h-3 w-2/3 rounded bg-slate-200/60" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <AlertCircle className="mb-2 h-5 w-5 text-rose-600" />
        <p className="text-sm font-semibold">{error || "Unable to load ID cards."}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setReloadToken((t) => t + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
          <Link
            href="/dashboard/id-cards"
            className="inline-flex items-center gap-1 text-xs font-semibold underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to ID cards
          </Link>
        </div>
      </div>
    );
  }

  const perPage = config.cardsPerPage || 8;
  const pages: IdCardPerson[][] = [];
  for (let i = 0; i < renderedPeople.length; i += perPage) {
    pages.push(renderedPeople.slice(i, i + perPage));
  }

  const layoutLabel =
    perPage === 6 ? "2×3 (6/A4)" : perPage === 10 ? "2×5 (10/A4)" : "2×4 (8/A4)";
  const hasMultipleBatches = activePeople.length > PRINT_BATCH_SIZE;
  const showClassButtons = type === "student" && classCounts.length > 1;
  const hasAuditFailures =
    imageAudit !== null &&
    (imageAudit.failedPhotoCodes.length > 0 ||
      imageAudit.failedAssetCount > 0 ||
      imageAudit.failedQrCount > 0);

  return (
    <div className="id-card-print-root space-y-5">
      {/* Scoped print CSS so @page A4 8mm margin applies exclusively to ID cards */}
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: 8mm;
          }

          html,
          html.dark,
          body,
          html.dark body {
            background: #ffffff !important;
            color: #0f172a !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .id-card-print-root {
            margin: 0 !important;
            padding: 0 !important;
          }

          .id-card-print-sheet {
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            background: #ffffff !important;
            gap: 3mm !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .id-card-print-sheet.id-card-page-break {
            break-after: page;
            page-break-after: always;
          }

          .id-card-print-cell {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Toolbar & Batch Controls (hidden in print) */}
      <div className="mx-auto max-w-[210mm] space-y-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold tabular-nums text-slate-900">
                {activePeople.length.toLocaleString("en-IN")}{" "}
                {type === "teacher" ? "Staff" : "Student"} ID Card
                {activePeople.length === 1 ? "" : "s"}
              </p>
              {usedOfflineCache && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-inset ring-amber-200">
                  <WifiOff className="h-3 w-3" />
                  Offline Cache
                </span>
              )}
              {missingPhotoCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold tabular-nums text-amber-800 ring-1 ring-inset ring-amber-200">
                  <ImageOff className="h-3 w-3" />
                  {missingPhotoCount.toLocaleString("en-IN")} missing photo
                  {missingPhotoCount === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <p className="text-xs tabular-nums text-slate-500">
              {useChunking
                ? `Showing Batch ${safeBatchIndex + 1} of ${totalBatches} (cards ${(batchStart + 1).toLocaleString("en-IN")}–${batchEnd.toLocaleString("en-IN")} of ${activePeople.length.toLocaleString("en-IN")}) · `
                : ""}
              Layout: {layoutLabel} · {pages.length} A4 page
              {pages.length === 1 ? "" : "s"} (enable Background Graphics in print dialog)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/dashboard/id-cards"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to ID cards</span>
            </Link>
            <button
              type="button"
              disabled={renderedPeople.length === 0 || isPreparingPrint}
              onClick={() => void handlePrepareAndPrint(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {isPreparingPrint ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span className="tabular-nums">
                    Checking photos {decodeProgress?.done ?? 0} /{" "}
                    {decodeProgress?.total ?? 0}
                  </span>
                </>
              ) : (
                <>
                  <Printer className="h-3.5 w-3.5" />
                  <span className="tabular-nums">
                    {useChunking
                      ? `Print Batch ${safeBatchIndex + 1} (${batchStart + 1}–${batchEnd})`
                      : `Print All (${renderedPeople.length.toLocaleString("en-IN")})`}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Low-RAM warning when Print All is chosen with >200 cards */}
        {printMode === "all" && activePeople.length > 200 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Printing {activePeople.length.toLocaleString("en-IN")} cards at once can slow down or crash low-RAM laptops. For safer printing, switch to{" "}
              <button
                type="button"
                onClick={() => setPrintMode("batch")}
                className="font-bold underline"
              >
                Batches of {PRINT_BATCH_SIZE}
              </button>{" "}
              or print one class at a time.
            </span>
          </div>
        )}

        {/* Image decode failure report */}
        {hasAuditFailures && imageAudit && (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <ImageOff className="h-4 w-4 shrink-0 text-amber-700" />
                <span className="tabular-nums">
                  {imageAudit.failedPhotoCodes.length > 0 &&
                    `${imageAudit.failedPhotoCodes.length} photo(s) failed to load`}
                  {imageAudit.failedPhotoCodes.length > 0 &&
                    (imageAudit.failedQrCount > 0 || imageAudit.failedAssetCount > 0) &&
                    " · "}
                  {imageAudit.failedQrCount > 0 &&
                    `${imageAudit.failedQrCount} QR code(s) not ready`}
                  {imageAudit.failedQrCount > 0 && imageAudit.failedAssetCount > 0 && " · "}
                  {imageAudit.failedAssetCount > 0 &&
                    `${imageAudit.failedAssetCount} logo/background image(s) failed`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePrepareAndPrint(false)}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <RefreshCw className="h-3 w-3" />
                  Recheck
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrepareAndPrint(true)}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
                >
                  <Printer className="h-3 w-3" />
                  Print Anyway
                </button>
              </div>
            </div>
            {imageAudit.failedPhotoCodes.length > 0 && (
              <p className="font-mono text-[11px] text-amber-900">
                Affected IDs:{" "}
                {imageAudit.failedPhotoCodes.slice(0, 20).join(", ")}
                {imageAudit.failedPhotoCodes.length > 20
                  ? ` (+${imageAudit.failedPhotoCodes.length - 20} more)`
                  : ""}
              </p>
            )}
          </div>
        )}

        {/* Print mode toggle when >100 cards */}
        {hasMultipleBatches && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Print Mode:
              </span>
              <button
                type="button"
                onClick={() => setPrintMode("batch")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  printMode === "batch"
                    ? "bg-[#0B1120] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Batches of {PRINT_BATCH_SIZE} (Safe)
              </button>
              <button
                type="button"
                onClick={() => setPrintMode("all")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                  printMode === "all"
                    ? "bg-[#0B1120] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Print All ({activePeople.length.toLocaleString("en-IN")})
              </button>
            </div>
          </div>
        )}

        {/* Class-wise quick filter buttons when multiple classes are loaded */}
        {showClassButtons && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Class:
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveClassFilter("all");
                setActiveBatchIndex(0);
              }}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                activeClassFilter === "all"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              All ({people.length.toLocaleString("en-IN")})
            </button>
            {classCounts.map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => {
                  setActiveClassFilter(cls.id);
                  setActiveBatchIndex(0);
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                  activeClassFilter === cls.id
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {cls.label} ({cls.count})
              </button>
            ))}
          </div>
        )}

        {/* Batch pagination bar (>100 cards) */}
        {useChunking && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Print Batches:
              </span>
              {Array.from({ length: totalBatches }, (_, idx) => {
                const start = idx * PRINT_BATCH_SIZE + 1;
                const end = Math.min(
                  (idx + 1) * PRINT_BATCH_SIZE,
                  activePeople.length
                );
                const isActive = idx === safeBatchIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveBatchIndex(idx)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                      isActive
                        ? "bg-[#0B1120] text-white shadow-xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    Batch {idx + 1}: {start}–{end}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safeBatchIndex === 0}
                onClick={() => setActiveBatchIndex((b) => Math.max(0, b - 1))}
                aria-label="Previous batch"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={safeBatchIndex >= totalBatches - 1}
                onClick={() =>
                  setActiveBatchIndex((b) => Math.min(totalBatches - 1, b + 1))
                }
                aria-label="Next batch"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {pages.length === 0 ? (
        <div className="mx-auto max-w-[210mm] rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
          No records selected for printing.
        </div>
      ) : (
        <div ref={sheetsRef} className="space-y-8 print:space-y-0">
          {pages.map((sheet, idx) => {
            const isLast = idx === pages.length - 1;
            return (
              <section
                key={`${activeClassFilter}-${printMode}-${safeBatchIndex}-${idx}`}
                className={`id-card-print-sheet print-paper mx-auto grid w-full max-w-[210mm] grid-cols-2 gap-4 bg-white p-5 shadow-sm print:max-w-none print:gap-3 print:p-0 print:shadow-none ${
                  !isLast ? "id-card-page-break break-after-page" : ""
                }`}
                style={{
                  pageBreakAfter: !isLast ? "always" : "auto",
                  breakAfter: !isLast ? "page" : "auto",
                  WebkitPrintColorAdjust: "exact",
                  printColorAdjust: "exact",
                }}
              >
                {sheet.map((person) => (
                  <div
                    key={person.id}
                    className="id-card-print-cell rounded-xl border border-dashed border-slate-300 p-1.5 break-inside-avoid"
                    style={{
                      breakInside: "avoid",
                      pageBreakInside: "avoid",
                      WebkitPrintColorAdjust: "exact",
                      printColorAdjust: "exact",
                    }}
                  >
                    <IdCardRenderer
                      config={config}
                      person={person}
                      schoolCode={schoolCode}
                    />
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
