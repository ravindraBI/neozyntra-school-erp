"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  LogOut,
  MapPin,
  Navigation,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  acquireCampusLocation,
  formatGeolocationError,
  formatSelfCheckInStatusLabel,
  type AcquiredCampusLocation,
  type SelfCheckInStatus,
} from "@/lib/attendance/self-checkin";

interface SelfAttendanceRecord {
  id: string;
  attendance_date: string;
  status: string;
  check_in_at: string;
  check_in_distance_m: number;
  check_out_at: string | null;
  check_out_distance_m: number | null;
  device_note: string | null;
}

interface SelfAttendanceResponse {
  date: string;
  configured: boolean;
  radiusMeters: number;
  schoolStartTime: string;
  allowedStatuses?: SelfCheckInStatus[];
  today: SelfAttendanceRecord | null;
  history: SelfAttendanceRecord[];
}

interface VerifiedLocationState extends AcquiredCampusLocation {
  distanceMeters: number;
  allowedRadiusMeters: number;
  recommendedStatus: "present" | "late";
}

const CHECKIN_STATUS_OPTIONS: {
  value: SelfCheckInStatus;
  label: string;
  activeClass: string;
}[] = [
  {
    value: "present",
    label: "Present",
    activeClass:
      "border-emerald-600 bg-emerald-600 text-white shadow-xs",
  },
  {
    value: "half_day",
    label: "Half Day",
    activeClass:
      "border-orange-500 bg-orange-500 text-white shadow-xs",
  },
  {
    value: "late",
    label: "Late",
    activeClass:
      "border-amber-500 bg-amber-500 text-white shadow-xs",
  },
];

function formatIstClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
      .format(new Date(iso))
      .toUpperCase();
  } catch {
    return "—";
  }
}

function formatShortDay(isoDate: string): string {
  try {
    const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      weekday: "short",
    }).format(new Date(y, m - 1, d));
  } catch {
    return isoDate;
  }
}

function statusPillClasses(status: string): string {
  if (status === "late") return "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300";
  if (status === "half_day") return "bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300";
  return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300";
}

export function SelfAttendanceCard() {
  const { data, isLoading, mutate } = useSWR<SelfAttendanceResponse>(
    "/api/teacher/self-attendance"
  );

  const inFlightRef = useRef(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [verifiedLoc, setVerifiedLoc] = useState<VerifiedLocationState | null>(
    null
  );
  const [selectedStatus, setSelectedStatus] =
    useState<SelfCheckInStatus>("present");
  const [remark, setRemark] = useState("");
  const [statusMsg, setStatusMsg] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const today = data?.today ?? null;
  const configured = data?.configured ?? false;
  const isCheckedIn = Boolean(today?.check_in_at);
  const isCheckedOut = Boolean(today?.check_out_at);
  const isBusy = busyLabel !== null;

  async function handleStartVerifyLocation() {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyLabel("Locating campus...");
    setStatusMsg(null);
    setVerifiedLoc(null);

    try {
      let loc: AcquiredCampusLocation;
      try {
        loc = await acquireCampusLocation({
          onStageChange: (stage) => {
            setBusyLabel(
              stage === "network"
                ? "Retrying via network location..."
                : "Locating campus..."
            );
          },
        });
      } catch (geoErr) {
        setStatusMsg({
          tone: "error",
          text: formatGeolocationError(geoErr),
        });
        return;
      }

      setBusyLabel("Checking campus boundary...");
      const res = await fetch("/api/teacher/self-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          lat: loc.lat,
          lng: loc.lng,
          accuracy: loc.accuracy,
          source: loc.source,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        distanceMeters?: number;
        allowedRadiusMeters?: number;
        recommendedStatus?: "present" | "late";
      };
      if (!res.ok || json.distanceMeters === undefined) {
        setStatusMsg({
          tone: "error",
          text: json.error || "Unable to verify campus boundary right now.",
        });
        return;
      }

      const rec = json.recommendedStatus === "late" ? "late" : "present";
      setVerifiedLoc({
        ...loc,
        distanceMeters: json.distanceMeters,
        allowedRadiusMeters: json.allowedRadiusMeters ?? data?.radiusMeters ?? 150,
        recommendedStatus: rec,
      });
      setSelectedStatus(rec);
    } catch {
      setStatusMsg({
        tone: "error",
        text: "Network error while verifying campus location.",
      });
    } finally {
      inFlightRef.current = false;
      setBusyLabel(null);
    }
  }

  async function handleConfirmCheckIn() {
    if (!verifiedLoc || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyLabel("Saving check-in...");
    setStatusMsg(null);

    try {
      const res = await fetch("/api/teacher/self-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_in",
          status: selectedStatus,
          remarks: remark.trim() || undefined,
          lat: verifiedLoc.lat,
          lng: verifiedLoc.lng,
          accuracy: verifiedLoc.accuracy,
          source: verifiedLoc.source,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg({
          tone: "error",
          text: json.error || "Unable to save campus check-in right now.",
        });
        return;
      }
      setVerifiedLoc(null);
      setRemark("");
      setStatusMsg({
        tone: "success",
        text: json.message || "Checked in successfully!",
      });
      await mutate();
    } catch {
      setStatusMsg({
        tone: "error",
        text: "Network error while marking attendance.",
      });
    } finally {
      inFlightRef.current = false;
      setBusyLabel(null);
    }
  }

  async function handleCheckOut() {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyLabel("Locating campus...");
    setStatusMsg(null);

    try {
      let loc: AcquiredCampusLocation;
      try {
        loc = await acquireCampusLocation({
          onStageChange: (stage) => {
            setBusyLabel(
              stage === "network"
                ? "Retrying via network location..."
                : "Locating campus..."
            );
          },
        });
      } catch (geoErr) {
        setStatusMsg({
          tone: "error",
          text: formatGeolocationError(geoErr),
        });
        return;
      }

      setBusyLabel("Checking out...");
      const res = await fetch("/api/teacher/self-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_out",
          lat: loc.lat,
          lng: loc.lng,
          accuracy: loc.accuracy,
          source: loc.source,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg({
          tone: "error",
          text: json.error || "Unable to verify campus check-out right now.",
        });
        return;
      }
      setStatusMsg({
        tone: "success",
        text: json.message || "Checked out successfully!",
      });
      await mutate();
    } catch {
      setStatusMsg({
        tone: "error",
        text: "Network error while checking out.",
      });
    } finally {
      inFlightRef.current = false;
      setBusyLabel(null);
    }
  }

  return (
    <section
      className="erp-card overflow-hidden rounded-3xl p-4 sm:p-5"
      aria-busy={isBusy}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-xs ${
              isCheckedOut
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : isCheckedIn
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : verifiedLoc
                    ? "bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
                    : "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
            }`}
          >
            {isCheckedIn || verifiedLoc ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <MapPin className="h-5 w-5" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                My School Check-In
              </h2>
              {data && configured && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  GPS Locked · {data.radiusMeters}m
                </span>
              )}
            </div>

            {isLoading && !data ? (
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Checking today&apos;s status...
              </p>
            ) : !configured ? (
              <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                Campus GPS location not set by Admin yet.
              </p>
            ) : isCheckedOut && today ? (
              <div className="mt-1 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-bold text-emerald-700 dark:text-emerald-400">
                  Checked In at {formatIstClock(today.check_in_at)} •{" "}
                  {today.check_in_distance_m}m from campus
                  <span
                    className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${statusPillClasses(
                      today.status
                    )}`}
                  >
                    {formatSelfCheckInStatusLabel(today.status)}
                  </span>
                </p>
                <p className="font-semibold text-slate-600 dark:text-slate-400">
                  Checked Out at {formatIstClock(today.check_out_at)} •{" "}
                  {today.check_out_distance_m ?? 0}m
                </p>
              </div>
            ) : isCheckedIn && today ? (
              <p className="mt-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Checked In at {formatIstClock(today.check_in_at)} •{" "}
                {today.check_in_distance_m}m from campus
                <span
                  className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${statusPillClasses(
                    today.status
                  )}`}
                >
                  {formatSelfCheckInStatusLabel(today.status)}
                </span>
              </p>
            ) : verifiedLoc ? (
              <p className="mt-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Location Verified · {verifiedLoc.distanceMeters}m from campus
                <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">
                  ({verifiedLoc.source === "network" ? "Network" : "GPS"} ±
                  {verifiedLoc.accuracy}m)
                </span>
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Not Checked In yet · Step 1 verifies campus location; Step 2 lets
                you pick Present, Half Day, or Late.
              </p>
            )}
          </div>
        </div>

        {/* Step 1 Action Button / Check Out */}
        {data && configured && !isCheckedOut && !verifiedLoc && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              void (isCheckedIn
                ? handleCheckOut()
                : handleStartVerifyLocation())
            }
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-60 ${
              isCheckedIn
                ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                : "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-emerald-500/25 hover:opacity-95"
            }`}
          >
            {isBusy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{busyLabel}</span>
              </>
            ) : isCheckedIn ? (
              <>
                <LogOut className="h-4 w-4" />
                <span>Check Out (GPS)</span>
              </>
            ) : (
              <>
                <Navigation className="h-4 w-4" />
                <span>Mark My Attendance (GPS)</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Step 2 — Status Selection & Confirm (shown once campus location is verified) */}
      {verifiedLoc && !isCheckedIn && (
        <div
          className="mt-3.5 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30"
          role="region"
          aria-label="Confirm attendance status"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Location Verified · {verifiedLoc.distanceMeters}m /{" "}
                {verifiedLoc.allowedRadiusMeters}m radius
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                Step 2: Select your status and tap Confirm Check-In.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setVerifiedLoc(null)}
              disabled={isBusy}
              aria-label="Cancel verified check-in"
              className="rounded-lg p-1 text-slate-500 hover:bg-white/70 hover:text-slate-800 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div
            className="grid grid-cols-3 gap-2"
            role="radiogroup"
            aria-label="Attendance status"
          >
            {CHECKIN_STATUS_OPTIONS.map((opt) => {
              const active = selectedStatus === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={isBusy}
                  onClick={() => setSelectedStatus(opt.value)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-[0.98] ${
                    active
                      ? opt.activeClass
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="teacher-self-att-remark"
              className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              Remark (optional)
            </label>
            <input
              id="teacher-self-att-remark"
              type="text"
              maxLength={200}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              disabled={isBusy}
              placeholder="e.g. Morning duty, traffic delay, half-day leave..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setVerifiedLoc(null);
                setRemark("");
              }}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleConfirmCheckIn()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{busyLabel}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Confirm Check-In ({formatSelfCheckInStatusLabel(selectedStatus)})
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          role={statusMsg.tone === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`mt-3 flex items-start gap-2 rounded-2xl border px-3 py-2 text-xs font-semibold ${
            statusMsg.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          }`}
        >
          {statusMsg.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Collapsible 30-day self-attendance log */}
      {data && data.history.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="flex w-full items-center justify-between text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              Recent 30-Day Check-In Log ({data.history.length})
            </span>
            {showHistory ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showHistory && (
            <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {data.history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {formatShortDay(h.attendance_date)}
                    </span>
                    <span
                      className={`ml-2 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusPillClasses(
                        h.status
                      )}`}
                    >
                      {formatSelfCheckInStatusLabel(h.status)}
                    </span>
                  </div>
                  <div className="text-right font-mono text-[10px] tabular-nums text-slate-600 dark:text-slate-300">
                    <div>
                      IN {formatIstClock(h.check_in_at)} · {h.check_in_distance_m}m
                    </div>
                    {h.check_out_at && (
                      <div className="text-slate-400">
                        OUT {formatIstClock(h.check_out_at)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
