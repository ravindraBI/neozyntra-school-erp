"use client";

import { useState } from "react";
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
} from "lucide-react";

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
  today: SelfAttendanceRecord | null;
  history: SelfAttendanceRecord[];
}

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

function requestCurrentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("GPS / Geolocation is not supported on this device."));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    });
  });
}

export function SelfAttendanceCard() {
  const { data, isLoading, mutate } = useSWR<SelfAttendanceResponse>(
    "/api/teacher/self-attendance"
  );

  const [busyAction, setBusyAction] = useState<"check_in" | "check_out" | null>(
    null
  );
  const [statusMsg, setStatusMsg] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const today = data?.today ?? null;
  const configured = data?.configured ?? false;
  const isCheckedIn = Boolean(today?.check_in_at);
  const isCheckedOut = Boolean(today?.check_out_at);

  async function handlePunch(action: "check_in" | "check_out") {
    setBusyAction(action);
    setStatusMsg(null);
    try {
      let pos: GeolocationPosition;
      try {
        pos = await requestCurrentPosition();
      } catch (geoErr) {
        const g = geoErr as GeolocationPositionError;
        if (g?.code === 1) {
          setStatusMsg({
            tone: "error",
            text: "Location permission denied. Please enable GPS / Location permission for this app in your browser or phone settings.",
          });
        } else if (g?.code === 3) {
          setStatusMsg({
            tone: "error",
            text: "GPS timed out. Move near a window or open area and tap again.",
          });
        } else {
          setStatusMsg({
            tone: "error",
            text:
              geoErr instanceof Error
                ? geoErr.message
                : "Could not read your GPS location.",
          });
        }
        return;
      }

      const res = await fetch("/api/teacher/self-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg({
          tone: "error",
          text: json.error || "Unable to verify campus attendance right now.",
        });
        return;
      }
      setStatusMsg({
        tone: "success",
        text:
          json.message ||
          (action === "check_in"
            ? "Checked in successfully!"
            : "Checked out successfully!"),
      });
      await mutate();
    } catch {
      setStatusMsg({
        tone: "error",
        text: "Network error while marking attendance.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <section className="erp-card overflow-hidden rounded-3xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-xs ${
              isCheckedOut
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : isCheckedIn
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
            }`}
          >
            {isCheckedIn ? (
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
                {today.status === "late" && (
                  <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    Late
                  </span>
                )}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Not Checked In yet · Tap below when inside school campus.
              </p>
            )}
          </div>
        </div>

        {/* Action Button */}
        {data && configured && !isCheckedOut && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handlePunch(isCheckedIn ? "check_out" : "check_in")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-60 ${
              isCheckedIn
                ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                : "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-emerald-500/25 hover:opacity-95"
            }`}
          >
            {busyAction !== null ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Verifying GPS...</span>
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

      {statusMsg && (
        <div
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
                      className={`ml-2 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        h.status === "late"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {h.status}
                    </span>
                  </div>
                  <div className="text-right font-mono text-[10px] text-slate-600 dark:text-slate-300 tabular-nums">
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
