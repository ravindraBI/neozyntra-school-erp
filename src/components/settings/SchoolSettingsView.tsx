"use client";

import { useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  CalendarRange,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Loader2,
  MapPin,
  Monitor,
  Moon,
  Navigation,
  Palette,
  PanelLeft,
  Plus,
  RotateCcw,
  Save,
  ScrollText,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Type,
  Upload,
  ExternalLink,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { formatShortDate } from "@/components/super-admin/helpers";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  DEFAULT_CBSE_GRADING_SCALE,
  LEGACY_LETTER_GRADING_SCALE,
  normalizeGradingScale,
  type GradingScaleTier,
} from "@/lib/exams/grading";
import {
  ALL_WEEKDAYS,
  formatOffDaysLabel,
  normalizeWorkingDays,
  type WeekdayShort,
} from "@/lib/school/working-days";
import { formatTimeInput } from "@/lib/school/validation";
import { compressImageFile } from "@/lib/utils/compress-image";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { formatRoleLabel } from "@/types/auth";
import { normalizeFeePolicyConfig } from "@/types/fees";
import {
  ACCENT_SWATCHES,
  DEFAULT_ACADEMIC_RULES,
  DEFAULT_WHATSAPP_TEMPLATES,
  FONT_OPTIONS,
  normalizeUiPreferences,
  normalizeWhatsAppTemplates,
  type AccentPreset,
  type AppFontFamily,
  type CardStyle,
  type ColorVibrancy,
  type SidebarTheme,
  type ThemeMode,
  type UiDensity,
  type WhatsAppTemplates,
} from "@/types/preferences";
import type {
  AcademicSessionRecord,
  SchoolDetails,
  SchoolSettingsRecord,
} from "@/types/school";

export type SettingsTabKey =
  | "branding"
  | "appearance"
  | "rules"
  | "whatsapp"
  | "security";

interface SchoolSettingsViewProps {
  initialTab?: SettingsTabKey;
}

const VARIABLE_CHIPS = [
  "{school_name}",
  "{student_name}",
  "{class_name}",
  "{amount}",
  "{date}",
];

export function SchoolSettingsView({
  initialTab = "branding",
}: SchoolSettingsViewProps) {
  const {
    school,
    settings,
    sessions,
    profile,
    updateSchool,
    updateSettings,
    updateSessions,
  } = useSchoolContext();
  const {
    prefs,
    accentHex,
    resolvedTheme,
    setTheme,
    setAccent,
    setVibrancy,
    setSidebarTheme,
    setFontFamily,
    setDensity,
    setCardStyle,
    applyPreferences,
    resetPreferences,
  } = useTheme();

  const isSchoolAdmin = profile.role === "school_admin";
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Tab 1: Profile & Branding
  const [name, setName] = useState(school.name);
  const [shortName, setShortName] = useState(settings?.short_name ?? "");
  const [udiseCode, setUdiseCode] = useState(settings?.udise_code ?? "");
  const [tagline, setTagline] = useState(settings?.tagline ?? "");
  const [phone, setPhone] = useState(school.phone ?? "");
  const [email, setEmail] = useState(school.email ?? "");
  const [address, setAddress] = useState(school.address ?? "");
  const [startTime, setStartTime] = useState(
    formatTimeInput(settings?.school_start_time)
  );
  const [endTime, setEndTime] = useState(
    formatTimeInput(settings?.school_end_time ?? "14:00:00")
  );
  const [campusLat, setCampusLat] = useState(
    settings?.campus_lat !== null && settings?.campus_lat !== undefined
      ? String(settings.campus_lat)
      : ""
  );
  const [campusLng, setCampusLng] = useState(
    settings?.campus_lng !== null && settings?.campus_lng !== undefined
      ? String(settings.campus_lng)
      : ""
  );
  const [attendanceRadius, setAttendanceRadius] = useState(
    String(settings?.attendance_radius_meters ?? 150)
  );
  const [detectingGps, setDetectingGps] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState(
    settings?.principal_signature_url ?? ""
  );
  const [stampUrl, setStampUrl] = useState(settings?.school_stamp_url ?? "");
  const [uploadingKind, setUploadingKind] = useState<
    null | "logo" | "signature" | "stamp"
  >(null);

  const logoRef = useRef<HTMLInputElement | null>(null);
  const sigRef = useRef<HTMLInputElement | null>(null);
  const stampRef = useRef<HTMLInputElement | null>(null);

  // Tab 3: Rules & Sessions
  const initialPrefs = normalizeUiPreferences(settings?.ui_preferences);
  const [receiptPrefix, setReceiptPrefix] = useState(
    settings?.receipt_prefix ?? "REC"
  );
  const [tcPrefix, setTcPrefix] = useState(settings?.tc_prefix ?? "TC");
  const [admissionPrefix, setAdmissionPrefix] = useState(
    initialPrefs.rules?.admission_prefix ?? DEFAULT_ACADEMIC_RULES.admission_prefix
  );
  const [minAttendancePct, setMinAttendancePct] = useState(
    initialPrefs.rules?.min_attendance_pct ??
      DEFAULT_ACADEMIC_RULES.min_attendance_pct
  );
  const [workingDays, setWorkingDays] = useState<"mon_sat" | "mon_fri">(
    initialPrefs.rules?.working_days ?? DEFAULT_ACADEMIC_RULES.working_days
  );
  const [activeWeekdays, setActiveWeekdays] = useState<WeekdayShort[]>(() =>
    normalizeWorkingDays(settings?.working_days)
  );
  const [feeDueDay, setFeeDueDay] = useState(
    initialPrefs.rules?.fee_due_day ?? DEFAULT_ACADEMIC_RULES.fee_due_day
  );

  // Fee Policy Config (school_settings.fee_config)
  const initialFeeConfig = normalizeFeePolicyConfig(settings?.fee_config);
  const [autoWaiveThirdChild, setAutoWaiveThirdChild] = useState(
    initialFeeConfig.autoWaiveThirdChild
  );
  const [roundingTolerance, setRoundingTolerance] = useState(
    String(initialFeeConfig.roundingTolerance)
  );
  const [requirePhysicalSlipNo, setRequirePhysicalSlipNo] = useState(
    initialFeeConfig.requirePhysicalSlipNo
  );
  const [defaultLateFee, setDefaultLateFee] = useState(
    String(initialFeeConfig.defaultLateFee)
  );

  // Grading Scale Config (school_settings.grading_scale)
  const [gradingScale, setGradingScale] = useState<GradingScaleTier[]>(() =>
    normalizeGradingScale(settings?.grading_scale)
  );

  // Inline Academic Session Creator
  const [newSessionName, setNewSessionName] = useState("2027-2028");
  const [newSessionStart, setNewSessionStart] = useState("2027-04-01");
  const [newSessionEnd, setNewSessionEnd] = useState("2028-03-31");
  const [isCreatingSession, setIsCreatingSession] = useState(false);

  // Tab 4: WhatsApp Templates
  const [templates, setTemplates] = useState<WhatsAppTemplates>(() =>
    normalizeWhatsAppTemplates(settings?.whatsapp_templates)
  );
  const [focusedTemplate, setFocusedTemplate] =
    useState<keyof WhatsAppTemplates>("fee_reminder");

  // Tab 5: Change Password
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  async function patchSettings(payload: Record<string, unknown>, okMsg: string) {
    setIsSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/school/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        school?: SchoolDetails;
        settings?: SchoolSettingsRecord;
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          tone: "error",
          message: json.error || "Failed to save settings.",
        });
        return;
      }
      if (json.school) updateSchool(json.school);
      if (json.settings) updateSettings(json.settings);
      setNotice({ tone: "success", message: okMsg });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUploadImage(
    kind: "logo" | "signature" | "stamp",
    file: File | undefined
  ) {
    if (!file) return;
    setUploadingKind(kind);
    setNotice(null);
    try {
      const compressed = await compressImageFile(file, "branding");
      const fd = new FormData();
      fd.append("file", compressed);
      if (kind !== "logo") fd.append("kind", kind);

      const url =
        kind === "logo" ? "/api/school/logo" : "/api/school/branding-asset";
      const res = await fetch(url, { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as {
        logoUrl?: string;
        logo_url?: string;
        url?: string;
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          tone: "error",
          message: json.error || `Failed to upload ${kind}.`,
        });
        return;
      }
      const uploadedLogoUrl = json.logoUrl ?? json.logo_url;
      if (kind === "logo" && uploadedLogoUrl) {
        updateSchool({ ...school, logo_url: uploadedLogoUrl });
      } else if (kind === "signature" && json.url) {
        setSignatureUrl(json.url);
        if (settings)
          updateSettings({ ...settings, principal_signature_url: json.url });
      } else if (kind === "stamp" && json.url) {
        setStampUrl(json.url);
        if (settings) updateSettings({ ...settings, school_stamp_url: json.url });
      }
      setNotice({
        tone: "success",
        message: `${
          kind === "logo"
            ? "School logo"
            : kind === "signature"
            ? "Principal signature"
            : "School stamp"
        } uploaded successfully.`,
      });
    } finally {
      setUploadingKind(null);
    }
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    setIsCreatingSession(true);
    setNotice(null);
    try {
      const res = await fetch("/api/school/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSessionName.trim(),
          start_date: newSessionStart,
          end_date: newSessionEnd,
          is_current: false,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        sessions?: AcademicSessionRecord[];
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          tone: "error",
          message: json.error || "Failed to create session.",
        });
        return;
      }
      if (json.sessions) updateSessions(json.sessions);
      setNotice({
        tone: "success",
        message: `Academic session ${newSessionName} created.`,
      });
    } finally {
      setIsCreatingSession(false);
    }
  }

  async function handleSetCurrentSession(sessionId: string) {
    setNotice(null);
    const res = await fetch(`/api/school/sessions/${sessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_current: true }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      sessions?: AcademicSessionRecord[];
      error?: string;
    };
    if (!res.ok) {
      setNotice({
        tone: "error",
        message: json.error || "Failed to update session.",
      });
      return;
    }
    if (json.sessions) updateSessions(json.sessions);
    setNotice({ tone: "success", message: "Current academic session updated." });
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (newPassword.length < 8) {
      setNotice({
        tone: "error",
        message: "New password must be at least 8 characters.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ tone: "error", message: "Passwords do not match." });
      return;
    }
    setIsChangingPassword(true);
    try {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      setNotice({
        tone: "success",
        message: "Password updated successfully.",
      });
    } finally {
      setIsChangingPassword(false);
    }
  }

  function handleDetectCampusLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNotice({
        tone: "error",
        message: "Geolocation is not supported in this browser.",
      });
      return;
    }
    setDetectingGps(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCampusLat(String(Math.round(pos.coords.latitude * 1e6) / 1e6));
        setCampusLng(String(Math.round(pos.coords.longitude * 1e6) / 1e6));
        setNotice({
          tone: "success",
          message: `GPS location captured (accuracy ±${Math.round(
            pos.coords.accuracy
          )}m). Verify on Google Maps and click Save Campus Location.`,
        });
        setDetectingGps(false);
      },
      (err) => {
        setNotice({
          tone: "error",
          message:
            err.code === 1
              ? "Location permission denied. Allow location access or paste coordinates from Google Maps."
              : "Could not detect GPS location. You can paste Latitude & Longitude manually from Google Maps.",
        });
        setDetectingGps(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  function handleSaveCampusLocation(e: React.FormEvent) {
    e.preventDefault();
    const trimmedLat = campusLat.trim();
    const trimmedLng = campusLng.trim();
    if ((trimmedLat && !trimmedLng) || (!trimmedLat && trimmedLng)) {
      setNotice({
        tone: "error",
        message: "Please enter both Latitude and Longitude, or leave both empty.",
      });
      return;
    }
    const radiusNum = Math.round(Number(attendanceRadius) || 150);
    if (radiusNum < 50 || radiusNum > 1000) {
      setNotice({
        tone: "error",
        message: "Allowed radius must be between 50m and 1000m.",
      });
      return;
    }
    void patchSettings(
      {
        campus_lat: trimmedLat ? Number(trimmedLat) : null,
        campus_lng: trimmedLng ? Number(trimmedLng) : null,
        attendance_radius_meters: radiusNum,
      },
      "Campus GPS location & attendance geofence saved."
    );
  }

  function insertChip(chip: string) {
    setTemplates((prev) => ({
      ...prev,
      [focusedTemplate]: `${prev[focusedTemplate]}${
        prev[focusedTemplate].endsWith(" ") || !prev[focusedTemplate] ? "" : " "
      }${chip}`,
    }));
  }

  const tabs: {
    key: SettingsTabKey;
    label: string;
    icon: ComponentType<{ className?: string }>;
  }[] =
    [
      { key: "branding", label: "Profile & Branding", icon: Building2 },
      { key: "appearance", label: "Appearance & Theme", icon: Palette },
      { key: "rules", label: "Academic & Rules", icon: Sliders },
      { key: "whatsapp", label: "WhatsApp Templates", icon: WhatsAppIcon },
      { key: "security", label: "Account & Security", icon: ShieldCheck },
    ];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          School Settings
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Branding, signature &amp; stamp, theme engine, document rules, WhatsApp templates &amp; account security.
        </p>
      </div>

      {/* Scrollable Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-card)]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setActiveTab(t.key);
                setNotice(null);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "nz-accent-btn shadow-xs"
                  : "text-[#52525B] hover:bg-[var(--surface-muted)] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
              }`}
            >
              <Icon className="h-3.5 w-3.5 stroke-[1.75]" />
              {t.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            notice.tone === "success"
              ? "border-emerald-200 bg-emerald-500/10 text-emerald-800 dark:border-emerald-500/25 dark:text-emerald-300"
              : "border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-500/25 dark:text-rose-300"
          }`}
        >
          {notice.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      )}

      {/* TAB 1: Profile & Branding */}
      {activeTab === "branding" && (
        <div className="space-y-4">
          {/* Asset Uploads */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
            <h2 className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
              Brand Identity, Signature &amp; Stamp
            </h2>
            <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">
              PNG/JPG/WEBP (max 2 MB) used across Fee Receipts, ID Cards, TC Certificates &amp; Report Cards.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {/* Logo */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-center">
                <p className="text-xs font-semibold text-[#171717] dark:text-[#E5E5E5]">School Logo</p>
                <div className="upload-checker mx-auto my-3 flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-dashed border-[var(--border-hover)]">
                  {school.logo_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={school.logo_url}
                      alt="School logo"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <Building2 className="h-7 w-7 stroke-[1.5] text-[#737373]" />
                  )}
                </div>
                <input
                  ref={logoRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    void handleUploadImage("logo", e.target.files?.[0])
                  }
                />
                {isSchoolAdmin && (
                  <button
                    type="button"
                    disabled={uploadingKind === "logo"}
                    onClick={() => logoRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[var(--surface-subtle)] dark:text-[#F5F5F5]"
                  >
                    {uploadingKind === "logo" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 stroke-[1.75]" />
                    )}
                    Upload Logo
                  </button>
                )}
              </div>

              {/* Principal Signature */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-center">
                <p className="text-xs font-semibold text-[#171717] dark:text-[#E5E5E5]">
                  Principal Signature
                </p>
                <div className="upload-checker mx-auto my-3 flex h-20 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-[var(--border-hover)]">
                  {signatureUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={signatureUrl}
                      alt="Principal signature"
                      className="max-h-16 max-w-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[11px] text-[#737373] dark:text-[#A1A1AA]">
                      Transparent PNG recommended
                    </span>
                  )}
                </div>
                <input
                  ref={sigRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    void handleUploadImage("signature", e.target.files?.[0])
                  }
                />
                {isSchoolAdmin && (
                  <button
                    type="button"
                    disabled={uploadingKind === "signature"}
                    onClick={() => sigRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[var(--surface-subtle)] dark:text-[#F5F5F5]"
                  >
                    {uploadingKind === "signature" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 stroke-[1.75]" />
                    )}
                    Upload Signature
                  </button>
                )}
              </div>

              {/* School Stamp */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-center">
                <p className="text-xs font-semibold text-[#171717] dark:text-[#E5E5E5]">
                  Official School Stamp
                </p>
                <div className="upload-checker mx-auto my-3 flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-dashed border-[var(--border-hover)]">
                  {stampUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={stampUrl}
                      alt="School stamp"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[10px] text-[#737373] dark:text-[#A1A1AA]">PNG</span>
                  )}
                </div>
                <input
                  ref={stampRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    void handleUploadImage("stamp", e.target.files?.[0])
                  }
                />
                {isSchoolAdmin && (
                  <button
                    type="button"
                    disabled={uploadingKind === "stamp"}
                    onClick={() => stampRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[var(--surface-subtle)] dark:text-[#F5F5F5]"
                  >
                    {uploadingKind === "stamp" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 stroke-[1.75]" />
                    )}
                    Upload Stamp
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Profile Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void patchSettings(
                {
                  name,
                  short_name: shortName.trim() || null,
                  udise_code: udiseCode.trim().toUpperCase() || null,
                  tagline,
                  phone,
                  email,
                  address,
                  school_start_time: startTime,
                  school_end_time: endTime,
                },
                "School profile & branding saved."
              );
            }}
            className="erp-card rounded-2xl p-5 space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-900">
              School Information &amp; Timings
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                School Name *
                <input
                  required
                  disabled={!isSchoolAdmin}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Short Name (Abbreviation)
                <input
                  disabled={!isSchoolAdmin}
                  maxLength={30}
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  placeholder="e.g., NEPS"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                UDISE Code
                <input
                  disabled={!isSchoolAdmin}
                  maxLength={20}
                  value={udiseCode}
                  onChange={(e) =>
                    setUdiseCode(e.target.value.toUpperCase())
                  }
                  placeholder="e.g., 23310100101"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-normal uppercase"
                />
                <span className="mt-0.5 block text-[10px] font-normal text-slate-500">
                  Printed automatically on official TCs &amp; Notice / Circular PDFs.
                </span>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Tagline / Motto
                <input
                  disabled={!isSchoolAdmin}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Excellence in Education & Character"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Contact Phone
                <input
                  disabled={!isSchoolAdmin}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Official Email
                <input
                  type="email"
                  disabled={!isSchoolAdmin}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Full Address
                <textarea
                  rows={2}
                  disabled={!isSchoolAdmin}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                School Start Time
                <input
                  type="time"
                  disabled={!isSchoolAdmin}
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                School End Time
                <input
                  type="time"
                  disabled={!isSchoolAdmin}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            {isSchoolAdmin && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Profile
                </button>
              </div>
            )}
          </form>

          {/* Campus Location & Geofenced Teacher Attendance Card */}
          <form
            onSubmit={handleSaveCampusLocation}
            className="erp-card rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <MapPin className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Campus Location &amp; Geofenced Teacher Attendance
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Lock teacher self check-in/out to your school campus using exact GPS coordinates.
                  </p>
                </div>
              </div>
              {isSchoolAdmin && (
                <button
                  type="button"
                  disabled={detectingGps}
                  onClick={handleDetectCampusLocation}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  {detectingGps ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Navigation className="h-3.5 w-3.5" />
                  )}
                  Detect Current School Location (GPS)
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Campus Latitude
                <input
                  disabled={!isSchoolAdmin}
                  value={campusLat}
                  onChange={(e) => {
                    const val = e.target.value;
                    // Support pasting "28.6139, 77.2090" straight from Google Maps
                    if (val.includes(",")) {
                      const [latP, lngP] = val.split(",").map((p) => p.trim());
                      if (latP && lngP && !Number.isNaN(Number(latP)) && !Number.isNaN(Number(lngP))) {
                        setCampusLat(latP);
                        setCampusLng(lngP);
                        return;
                      }
                    }
                    setCampusLat(val);
                  }}
                  placeholder="e.g., 28.613939"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-normal"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Campus Longitude
                <input
                  disabled={!isSchoolAdmin}
                  value={campusLng}
                  onChange={(e) => setCampusLng(e.target.value)}
                  placeholder="e.g., 77.209021"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-normal"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Allowed Radius (meters)
                <input
                  type="number"
                  min={50}
                  max={1000}
                  disabled={!isSchoolAdmin}
                  value={attendanceRadius}
                  onChange={(e) => setAttendanceRadius(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-normal"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {[100, 150, 250, 500].map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={!isSchoolAdmin}
                      onClick={() => setAttendanceRadius(String(r))}
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                        Number(attendanceRadius) === r
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {r}m
                    </button>
                  ))}
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {campusLat.trim() && campusLng.trim() &&
              !Number.isNaN(Number(campusLat)) && !Number.isNaN(Number(campusLng)) ? (
                <a
                  href={`https://www.google.com/maps?q=${encodeURIComponent(
                    `${campusLat.trim()},${campusLng.trim()}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Verify on Google Maps
                </a>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Tip: You can also right-click your school on Google Maps and paste &quot;lat, lng&quot; into Latitude.
                </p>
              )}

              {isSchoolAdmin && (
                <button
                  type="submit"
                  disabled={isSaving}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Campus Location
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: Live Appearance & Theme Studio */}
      {activeTab === "appearance" && (
        <div className="space-y-5">
          {/* Live Interactive Mini Preview */}
          <div className="erp-card overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)] px-5 py-3">
              <div className="flex items-center gap-2">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-text)",
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                    Live Appearance &amp; Theme Studio
                  </h2>
                  <p className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                    Every change applies instantaneously across the entire Admin workspace.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetPreferences}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[#475569] hover:border-[var(--border-hover)] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Defaults
              </button>
            </div>

            <div className="grid gap-4 bg-[var(--surface-canvas)] p-4 sm:grid-cols-12">
              {/* Mini Sidebar Preview */}
              <div
                className={`hidden rounded-xl border p-3 sm:col-span-3 sm:block ${
                  prefs.sidebarTheme === "dark"
                    ? "border-slate-700 bg-[#0F172A] text-slate-200 dark:border-[#262626] dark:bg-[#121212]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[#0F172A]"
                }`}
              >
                <div className="flex items-center gap-2 pb-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/brand/eduzyntra-icon.png"
                    alt="EduZyntra"
                    className="h-6 w-6 shrink-0 rounded-md"
                  />
                  <span className="text-xs font-semibold">EduZyntra</span>
                </div>
                <div className="space-y-1 text-[11px]">
                  <div
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 font-semibold"
                    style={{
                      backgroundColor:
                        prefs.sidebarTheme === "dark"
                          ? "color-mix(in srgb, var(--accent) 24%, transparent)"
                          : "var(--accent-soft)",
                      color:
                        prefs.sidebarTheme === "dark"
                          ? "#FFFFFF"
                          : "var(--accent-text)",
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                    Dashboard
                  </div>
                  <div className="flex items-center gap-2 px-2 py-1 opacity-75">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        prefs.vibrancy === "vibrant"
                          ? "bg-emerald-500"
                          : "bg-slate-400"
                      }`}
                    />
                    Fees &amp; Receipts
                  </div>
                  <div className="flex items-center gap-2 px-2 py-1 opacity-75">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        prefs.vibrancy === "vibrant"
                          ? "bg-indigo-500"
                          : "bg-slate-400"
                      }`}
                    />
                    Students
                  </div>
                </div>
              </div>

              {/* Mini Workspace Preview */}
              <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-9">
                <div className="erp-card relative flex-1 min-w-[200px] overflow-hidden rounded-xl p-3.5">
                  <span
                    aria-hidden="true"
                    className="nz-kpi-hairline absolute inset-x-0 top-0 h-[2.5px] bg-emerald-500"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#A1A1AA]">
                      Today&apos;s Fees
                    </span>
                    <span className="nz-icon-well inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="mt-1.5 text-lg font-bold tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
                    ₹42,500
                  </p>
                  <p className="text-[10px] text-[#64748B] dark:text-[#A1A1AA]">
                    Font: {FONT_OPTIONS.find((f) => f.id === prefs.fontFamily)?.label} · {prefs.cardStyle === "elevated" ? "Crisp Elevated" : "Soft Flat"}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {/* Live Accent Progress Ring */}
                  <div className="relative h-12 w-12 shrink-0">
                    <svg className="h-12 w-12 -rotate-90" viewBox="0 0 36 36">
                      <circle
                        cx="18"
                        cy="18"
                        r="14"
                        fill="none"
                        stroke={resolvedTheme === "dark" ? "#262626" : "#E2E8F0"}
                        strokeWidth="4"
                      />
                      <circle
                        cx="18"
                        cy="18"
                        r="14"
                        fill="none"
                        stroke={accentHex}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray="88"
                        strokeDashoffset="18"
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums text-[#0F172A] dark:text-[#F5F5F5]">
                      80%
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="nz-accent-btn inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-[11px] font-semibold">
                      Primary Action
                    </span>
                    <span
                      className="inline-flex items-center justify-center rounded-lg px-3 py-1 text-[10px] font-semibold"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent-text)",
                      }}
                    >
                      Active Tab / Pill
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* All 7 Studio Controls */}
          <div className="erp-card rounded-2xl p-5 space-y-6">
            {/* 1. Theme Mode */}
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                1. Theme Mode
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                Light mode uses deepened canvas (#F3F5F9) with crisp elevated white cards. Dark mode uses sleek Obsidian.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    { id: "light", label: "Light", icon: Sun, desc: "Crisp white cards on cool canvas" },
                    { id: "dark", label: "Dark", icon: Moon, desc: "Obsidian dark with muted tints" },
                    { id: "system", label: "System", icon: Monitor, desc: "Follows OS preference" },
                  ] as { id: ThemeMode; label: string; icon: typeof Sun; desc: string }[]
                ).map((m) => {
                  const Icon = m.icon;
                  const active = prefs.theme === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTheme(m.id)}
                      className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/25"
                          : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)]"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <Icon
                          className={`h-5 w-5 stroke-[1.75] ${
                            active
                              ? "text-[var(--accent-text)]"
                              : "text-[#64748B] dark:text-[#A1A1AA]"
                          }`}
                        />
                        {active && (
                          <span
                            className="flex h-4 w-4 items-center justify-center rounded-full"
                            style={{
                              backgroundColor: "var(--accent)",
                              color: "var(--accent-fg)",
                            }}
                          >
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="mt-2 text-sm font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                        {m.label}
                      </span>
                      <span className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                        {m.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Brand Accent Color */}
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                2. Brand Accent Color
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                Dynamically colors primary CTA buttons, active sidebar item, active tabs, progress rings, and focus rings.
              </p>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {ACCENT_SWATCHES.map((s) => {
                  const active = prefs.accent === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setAccent(s.id as AccentPreset)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent)]/30"
                          : "border-[var(--border)] bg-[var(--surface-muted)] text-[#334155] hover:border-[var(--border-hover)] dark:text-[#E5E5E5]"
                      }`}
                    >
                      <span
                        className="flex h-4 w-4 items-center justify-center rounded-full ring-1 ring-black/10"
                        style={{ backgroundColor: s.swatch }}
                      >
                        {active && <Check className="h-2.5 w-2.5 text-white stroke-[3]" />}
                      </span>
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Color Vibrancy & 4. Sidebar Theme */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                  3. Color Vibrancy
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                  Flowora-style pastel icon wells &amp; hairline accents vs crisp monochrome.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: "vibrant",
                        label: "Vibrant Accent",
                        desc: "Colored icon wells & hairline bars",
                      },
                      {
                        id: "minimal",
                        label: "Minimal Monochrome",
                        desc: "Restrained architectural gray",
                      },
                    ] as { id: ColorVibrancy; label: string; desc: string }[]
                  ).map((v) => {
                    const active = prefs.vibrancy === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVibrancy(v.id)}
                        className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/25"
                            : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)]"
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              v.id === "vibrant" ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              v.id === "vibrant" ? "bg-indigo-500" : "bg-slate-500"
                            }`}
                          />
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              v.id === "vibrant" ? "bg-amber-500" : "bg-slate-600"
                            }`}
                          />
                        </div>
                        <span className="mt-2 text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                          {v.label}
                        </span>
                        <span className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                          {v.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                  4. Sidebar Theme
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                  Match current light/dark mode or pin a sleek dark left rail in Light Mode.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: "match",
                        label: "Match Mode",
                        desc: "Light in Light · Dark in Dark",
                      },
                      {
                        id: "dark",
                        label: "Always Dark Rail",
                        desc: "Eduplex-style contrast rail",
                      },
                    ] as { id: SidebarTheme; label: string; desc: string }[]
                  ).map((st) => {
                    const active = prefs.sidebarTheme === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSidebarTheme(st.id)}
                        className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/25"
                            : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)]"
                        }`}
                      >
                        <PanelLeft
                          className={`h-4 w-4 ${
                            st.id === "dark"
                              ? "text-slate-900 dark:text-white"
                              : "text-[var(--accent-text)]"
                          }`}
                        />
                        <span className="mt-2 text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                          {st.label}
                        </span>
                        <span className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                          {st.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 5. Font Family */}
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                <Type className="h-4 w-4 text-[var(--accent-text)]" />
                5. Font Family
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                Google Fonts preloaded via Next.js — switching applies immediately to headings, tables, and forms.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {FONT_OPTIONS.map((font) => {
                  const active = prefs.fontFamily === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => setFontFamily(font.id as AppFontFamily)}
                      style={{ fontFamily: font.cssVar }}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/25"
                          : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)]"
                      }`}
                    >
                      <span className="text-base font-bold leading-tight text-[#0F172A] dark:text-[#F5F5F5]">
                        Aa
                      </span>
                      <span className="mt-1 text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                        {font.label}
                      </span>
                      <span className="text-[10.5px] text-[#64748B] dark:text-[#A1A1AA]">
                        {font.sample}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 6. UI Density & 7. Card Border & Shadow Style */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                  6. UI Density
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                  Adjust table row height and card padding for high-density screens.
                </p>
                <div className="mt-3 inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-1">
                  {(
                    [
                      { id: "comfortable", label: "Comfortable" },
                      { id: "compact", label: "Compact" },
                    ] as { id: UiDensity; label: string }[]
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDensity(d.id)}
                      className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                        prefs.density === d.id
                          ? "nz-accent-btn shadow-xs"
                          : "text-[#475569] hover:text-[#0F172A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F5F5F5]">
                  7. Card Border &amp; Shadow Style
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                  Crisp elevated edges vs minimal flat outlines.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: "elevated",
                        label: "Crisp Elevated",
                        icon: Layers,
                        desc: "Sharp border + soft lift",
                      },
                      {
                        id: "flat",
                        label: "Soft Flat",
                        icon: Square,
                        desc: "Subtle flat hairline",
                      },
                    ] as {
                      id: CardStyle;
                      label: string;
                      icon: typeof Layers;
                      desc: string;
                    }[]
                  ).map((cs) => {
                    const Icon = cs.icon;
                    const active = prefs.cardStyle === cs.id;
                    return (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => setCardStyle(cs.id)}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/25"
                            : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)]"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? "text-[var(--accent-text)]"
                              : "text-[#64748B] dark:text-[#A1A1AA]"
                          }`}
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-[#0F172A] dark:text-[#F5F5F5]">
                            {cs.label}
                          </span>
                          <span className="block text-[10.5px] text-[#64748B] dark:text-[#A1A1AA]">
                            {cs.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {isSchoolAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
                <p className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                  Saved locally immediately. Sync to School Settings so new devices inherit this brand theme.
                </p>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    applyPreferences(prefs);
                    void patchSettings(
                      { ui_preferences: prefs },
                      "Theme Studio preferences synced to school settings."
                    );
                  }}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Theme to School Settings
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Academic & Document Rules + Sessions Manager */}
      {activeTab === "rules" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const syncedLegacyRule: "mon_sat" | "mon_fri" =
                !activeWeekdays.includes("Sat") && !activeWeekdays.includes("Sun")
                  ? "mon_fri"
                  : "mon_sat";
              setWorkingDays(syncedLegacyRule);
              void patchSettings(
                {
                  receipt_prefix: receiptPrefix,
                  tc_prefix: tcPrefix,
                  working_days: activeWeekdays,
                  ui_preferences: {
                    ...prefs,
                    rules: {
                      admission_prefix: admissionPrefix,
                      min_attendance_pct: Number(minAttendancePct) || 75,
                      working_days: syncedLegacyRule || workingDays,
                      fee_due_day: Number(feeDueDay) || 10,
                    },
                  },
                },
                "Academic, working days & document rules saved."
              );
            }}
            className="erp-card rounded-2xl p-5 space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-900">
              Document Prefixes &amp; Academic Policies
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-slate-700">
                Receipt Prefix
                <input
                  disabled={!isSchoolAdmin}
                  value={receiptPrefix}
                  onChange={(e) => setReceiptPrefix(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal uppercase"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                TC Prefix
                <input
                  disabled={!isSchoolAdmin}
                  value={tcPrefix}
                  onChange={(e) => setTcPrefix(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal uppercase"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Admission Prefix
                <input
                  disabled={!isSchoolAdmin}
                  value={admissionPrefix}
                  onChange={(e) =>
                    setAdmissionPrefix(e.target.value.toUpperCase())
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal uppercase"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Min Attendance Warning (%)
                <input
                  type="number"
                  min={30}
                  max={100}
                  disabled={!isSchoolAdmin}
                  value={minAttendancePct}
                  onChange={(e) => setMinAttendancePct(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Monthly Fee Due Day
                <input
                  type="number"
                  min={1}
                  max={28}
                  disabled={!isSchoolAdmin}
                  value={feeDueDay}
                  onChange={(e) => setFeeDueDay(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums"
                />
              </label>

              <div className="sm:col-span-3 space-y-1.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    School Working Days (Mon–Sun)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Off-days:{" "}
                    <strong className="text-rose-600">
                      {formatOffDaysLabel(activeWeekdays)}
                    </strong>
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ALL_WEEKDAYS.map((day) => {
                    const selected = activeWeekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        disabled={!isSchoolAdmin}
                        onClick={() => {
                          setActiveWeekdays((prev) => {
                            if (prev.includes(day)) {
                              if (prev.length <= 1) return prev; // Keep at least 1 day active
                              return prev.filter((d) => d !== day);
                            }
                            return ALL_WEEKDAYS.filter(
                              (d) => d === day || prev.includes(d)
                            );
                          });
                        }}
                        aria-pressed={selected}
                        className={`rounded-full border px-4 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                          selected
                            ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                            : "border-slate-300 bg-slate-50 text-slate-500 hover:border-slate-400 hover:text-slate-700"
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500">
                  Attendance &amp; School Calendar automatically highlight unselected days as weekly off-days.
                </p>
              </div>
            </div>
            {isSchoolAdmin && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Rules
                </button>
              </div>
            )}
          </form>

          {/* Fee Policy Card (school_settings.fee_config) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void patchSettings(
                {
                  fee_config: {
                    autoWaiveThirdChild,
                    roundingTolerance: Number(roundingTolerance) || 0,
                    requirePhysicalSlipNo,
                    defaultLateFee: Number(defaultLateFee) || 0,
                  },
                },
                "SaaS Fee Policy rules saved."
              );
            }}
            className="erp-card rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Enterprise Fee Policy
                </h2>
                <p className="text-xs text-slate-500">
                  School-specific billing, 3rd-child waiver, rounding tolerance, physical slip book guard, and default late fee rules.
                </p>
              </div>
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                Per-School SaaS Config
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                <input
                  type="checkbox"
                  disabled={!isSchoolAdmin}
                  checked={autoWaiveThirdChild}
                  onChange={(e) => setAutoWaiveThirdChild(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span>
                  <span className="block font-bold text-slate-900">
                    Auto-Waive 3rd Child Tuition
                  </span>
                  <span className="mt-0.5 block text-slate-500">
                    Automatically waives 100% tuition of the lowest-grade active child in families with 3 or more enrolled children.
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                <input
                  type="checkbox"
                  disabled={!isSchoolAdmin}
                  checked={requirePhysicalSlipNo}
                  onChange={(e) => setRequirePhysicalSlipNo(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span>
                  <span className="block font-bold text-slate-900">
                    Require Physical Slip Book No.
                  </span>
                  <span className="mt-0.5 block text-slate-500">
                    Makes Physical Slip No mandatory on every receipt collected at the counter (duplicates are always blocked).
                  </span>
                </span>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Rounding Tolerance (₹)
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  disabled={!isSchoolAdmin}
                  value={roundingTolerance}
                  onChange={(e) => setRoundingTolerance(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums"
                />
                <span className="mt-1 block text-[11px] font-normal text-slate-500">
                  Balances ≤ this amount (default ₹0.50) are marked as &quot;Cleared&quot;.
                </span>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Default Late Fee (₹)
                <input
                  type="number"
                  min={0}
                  max={50000}
                  step="0.01"
                  disabled={!isSchoolAdmin}
                  value={defaultLateFee}
                  onChange={(e) => setDefaultLateFee(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal tabular-nums"
                />
                <span className="mt-1 block text-[11px] font-normal text-slate-500">
                  Prefilled automatically in the Collect Fee modal (editable per receipt).
                </span>
              </label>
            </div>

            {isSchoolAdmin && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Fee Policy
                </button>
              </div>
            )}
          </form>

          {/* Academic Grading Scale Card (school_settings.grading_scale) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void patchSettings(
                { grading_scale: gradingScale },
                "Grading scale saved as the single source of truth across Admin, Teacher App & Printables."
              );
            }}
            className="erp-card rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Academic Grading Scale
                </h2>
                <p className="text-xs text-slate-500">
                  Single source of truth for Teacher App, Admin Marks Entry, Marksheets, Report Cards &amp; Certificates.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!isSchoolAdmin}
                  onClick={() =>
                    setGradingScale(
                      DEFAULT_CBSE_GRADING_SCALE.map((t) => ({ ...t }))
                    )
                  }
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                >
                  Preset: CBSE / MP-Board (A1–E)
                </button>
                <button
                  type="button"
                  disabled={!isSchoolAdmin}
                  onClick={() =>
                    setGradingScale(
                      LEGACY_LETTER_GRADING_SCALE.map((t) => ({ ...t }))
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Preset: Classic (A+–F, 33% Pass)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Grade</th>
                    <th className="px-3 py-2">Min %</th>
                    <th className="px-3 py-2">Label (Optional)</th>
                    <th className="px-3 py-2 text-center">Pass</th>
                    {isSchoolAdmin && (
                      <th className="px-3 py-2 text-right">Remove</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {gradingScale.map((tier, idx) => (
                    <tr key={`${idx}`}>
                      <td className="px-3 py-2">
                        <input
                          required
                          disabled={!isSchoolAdmin}
                          maxLength={6}
                          value={tier.grade}
                          onChange={(e) =>
                            setGradingScale((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, grade: e.target.value.toUpperCase() }
                                  : row
                              )
                            )
                          }
                          className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs font-bold uppercase"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          required
                          disabled={!isSchoolAdmin}
                          value={tier.minPct}
                          onChange={(e) =>
                            setGradingScale((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, minPct: Number(e.target.value) }
                                  : row
                              )
                            )
                          }
                          className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          disabled={!isSchoolAdmin}
                          maxLength={40}
                          value={tier.label ?? ""}
                          placeholder="e.g., Needs Improvement"
                          onChange={(e) =>
                            setGradingScale((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, label: e.target.value || undefined }
                                  : row
                              )
                            )
                          }
                          className="w-full min-w-[140px] rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          disabled={!isSchoolAdmin}
                          checked={tier.passing ?? tier.minPct >= 33}
                          onChange={(e) =>
                            setGradingScale((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, passing: e.target.checked }
                                  : row
                              )
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                        />
                      </td>
                      {isSchoolAdmin && (
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            disabled={gradingScale.length <= 1}
                            onClick={() =>
                              setGradingScale((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                            title="Remove grade tier"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {isSchoolAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setGradingScale((prev) => [
                      ...prev,
                      { grade: "G", minPct: 0, passing: false },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Grade Tier
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Grading Scale
                </button>
              </div>
            )}
          </form>

          {/* Academic Sessions Manager */}
          <div className="erp-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Academic Sessions
              </h2>
            </div>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">{s.name}</p>
                    <p className="tabular-nums text-slate-500">
                      {formatShortDate(s.start_date)} –{" "}
                      {formatShortDate(s.end_date)}
                    </p>
                  </div>
                  {s.is_current ? (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                      Current Session
                    </span>
                  ) : (
                    isSchoolAdmin && (
                      <button
                        type="button"
                        onClick={() => void handleSetCurrentSession(s.id)}
                        className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Set as Current
                      </button>
                    )
                  )}
                </div>
              ))}
            </div>

            {isSchoolAdmin && (
              <form
                onSubmit={handleCreateSession}
                className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-4 sm:items-end"
              >
                <label className="text-xs font-semibold text-slate-700">
                  Session Name
                  <input
                    required
                    value={newSessionName}
                    onChange={(e) => setNewSessionName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Start Date
                  <input
                    required
                    type="date"
                    value={newSessionStart}
                    onChange={(e) => setNewSessionStart(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  End Date
                  <input
                    required
                    type="date"
                    value={newSessionEnd}
                    onChange={(e) => setNewSessionEnd(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-normal"
                  />
                </label>
                <button
                  type="submit"
                  disabled={isCreatingSession}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: WhatsApp Templates */}
      {activeTab === "whatsapp" && (
        <div className="erp-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                WhatsApp Message Templates
              </h2>
              <p className="text-xs text-slate-500">
                Click a variable chip to insert it into the currently selected template.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTemplates(DEFAULT_WHATSAPP_TEMPLATES)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Default
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {VARIABLE_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => insertChip(chip)}
                className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                + {chip}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(
              [
                { key: "fee_reminder", label: "Fee Reminder" },
                { key: "absentee_alert", label: "Absentee Alert" },
                { key: "exam_result", label: "Exam Result" },
                { key: "ptm_slot_pass", label: "PTM Slot Pass" },
              ] as { key: keyof WhatsAppTemplates; label: string }[]
            ).map((tpl) => (
              <label
                key={tpl.key}
                className="block text-xs font-semibold text-slate-700"
              >
                {tpl.label}
                <textarea
                  rows={4}
                  disabled={!isSchoolAdmin}
                  onFocus={() => setFocusedTemplate(tpl.key)}
                  value={templates[tpl.key]}
                  onChange={(e) =>
                    setTemplates((prev) => ({
                      ...prev,
                      [tpl.key]: e.target.value,
                    }))
                  }
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-normal leading-relaxed ${
                    focusedTemplate === tpl.key
                      ? "border-indigo-400 ring-2 ring-indigo-500/15"
                      : "border-slate-200"
                  }`}
                />
              </label>
            ))}
          </div>

          {isSchoolAdmin && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() =>
                  void patchSettings(
                    { whatsapp_templates: templates },
                    "WhatsApp templates saved."
                  )
                }
                className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm"
              >
                <Save className="h-3.5 w-3.5" />
                Save Templates
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Account & Security */}
      {activeTab === "security" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="erp-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Change Password
              </h2>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                New Password (min 8 chars)
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Confirm New Password
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
                />
              </label>
              <button
                type="submit"
                disabled={isChangingPassword}
                className="nz-accent-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm disabled:opacity-60"
              >
                {isChangingPassword && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Update Password
              </button>
            </form>
          </div>

          <div className="erp-card rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Account Profile &amp; Data Backup
            </h2>
            <div className="rounded-xl bg-slate-50 p-3.5 text-xs space-y-1">
              <p className="font-bold text-slate-900">{profile.full_name}</p>
              <p className="text-slate-600">{profile.email}</p>
              <p className="text-indigo-700 font-semibold">
                Role: {formatRoleLabel(profile.role)}
              </p>
              <p className="text-slate-500 font-mono">
                School Code: {school.school_code}
              </p>
            </div>

            <div className="space-y-2">
              <Link
                href="/dashboard/reports"
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  Export Full Excel Data Backup (Reports Hub)
                </span>
                <span>→</span>
              </Link>
              {isSchoolAdmin && (
                <Link
                  href="/dashboard/logs"
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <span className="inline-flex items-center gap-2">
                    <ScrollText className="h-4 w-4 text-indigo-600" />
                    Inspect School Audit Logs
                  </span>
                  <span>→</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
