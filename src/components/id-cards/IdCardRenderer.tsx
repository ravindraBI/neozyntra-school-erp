"use client";

import {
  BookOpen,
  Calendar,
  Droplet,
  Hash,
  MapPin,
  Phone,
  User,
} from "lucide-react";
import { formatShortDate } from "@/components/super-admin/helpers";
import type { IdCardConfig, IdCardPerson } from "@/types/sprint4b";
import { QrCodeBadge } from "./QrCodeBadge";

interface IdCardRendererProps {
  config: IdCardConfig;
  person: IdCardPerson;
  schoolCode: string;
}

function getFontCss(family: IdCardConfig["fontFamily"]): string {
  switch (family) {
    case "Plus Jakarta Sans":
      return "'Plus Jakarta Sans', var(--font-inter), sans-serif";
    case "Roboto":
      return "Roboto, var(--font-inter), sans-serif";
    case "Poppins":
      return "Poppins, var(--font-inter), sans-serif";
    default:
      return "var(--font-inter), ui-sans-serif, system-ui, sans-serif";
  }
}

export function IdCardRenderer({
  config,
  person,
  schoolCode,
}: IdCardRendererProps) {
  const scholarDisplay = (person.scholarNo ?? "").trim() || person.code;
  const qrPayload = [
    schoolCode,
    person.type === "student" ? scholarDisplay : person.code,
    person.name,
    person.subtitle,
    person.phone ?? "",
  ].join(" | ");

  const displayName = config.schoolName.trim() || "School Name";
  const displaySession = config.academicSession.trim() || "2026-2027";
  const initials = person.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const headerSize = config.headerFontSize || 11;
  const nameSize = config.nameFontSize || 11;
  const bodySize = config.bodyFontSize || 8.5;
  const wmOpacity =
    typeof config.watermarkOpacity === "number"
      ? config.watermarkOpacity
      : 0.12;

  return (
    <div
      style={{
        height: `${config.cardHeight}px`,
        borderColor: config.borderColor,
        fontFamily: getFontCss(config.fontFamily),
        breakInside: "avoid",
        pageBreakInside: "avoid",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
      className="relative flex w-full flex-col overflow-hidden rounded-lg border-2 bg-white shadow-xs break-inside-avoid print:shadow-none"
    >
      {/* Optional Full-Bleed Background Image */}
      {config.bgImageUrl && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={config.bgImageUrl}
          alt=""
          aria-hidden="true"
          data-id-asset="bg"
          style={{
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}

      {/* Optional Background Logo Watermark */}
      {config.showWatermark && config.logoUrl && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={config.logoUrl}
          alt=""
          aria-hidden="true"
          data-id-asset="watermark"
          style={{
            opacity: wmOpacity,
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
          className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 object-contain"
        />
      )}

      {/* Header Band */}
      <div
        style={{
          backgroundColor: config.headerBg,
          color: config.headerText,
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
        className="relative flex shrink-0 items-center gap-2 px-2.5 py-1.5"
      >
        {config.logoUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={config.logoUrl}
            alt="Logo"
            data-id-asset="logo"
            className="h-8 w-8 shrink-0 rounded-full bg-white object-cover ring-1 ring-black/10"
          />
        ) : (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/80 text-[10px] font-extrabold text-slate-900">
            {displayName.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <p
            style={{ fontSize: `${headerSize}px` }}
            className="truncate font-extrabold uppercase tracking-tight"
          >
            {displayName}
          </p>
          {config.schoolTagline && (
            <p className="truncate text-[8px] font-medium opacity-85">
              {config.schoolTagline}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded bg-black/15 px-1.5 py-0.5 text-[7.5px] font-bold uppercase tracking-wider">
          {person.type === "teacher" ? "STAFF" : displaySession}
        </span>
      </div>

      {/* Name Highlight Ribbon */}
      <div
        style={{
          backgroundColor: config.nameBg,
          color: config.nameText,
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
        className="relative flex shrink-0 items-center justify-between gap-2 border-b border-black/10 px-2.5 py-1"
      >
        <p
          style={{ fontSize: `${nameSize}px` }}
          className="truncate font-extrabold uppercase tracking-tight"
        >
          {person.name}
        </p>
        <span className="shrink-0 text-[9px] font-bold opacity-90">
          {person.subtitle}
        </span>
      </div>

      {/* Main Content */}
      <div className="relative flex min-h-0 flex-1 items-center gap-2.5 px-2.5 py-1.5">
        {/* Photo Box */}
        <div className="flex h-[74px] w-[58px] shrink-0 items-center justify-center overflow-hidden rounded border border-slate-300 bg-slate-100">
          {person.photoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={person.photoUrl}
              alt={person.name}
              data-id-photo="true"
              data-person-code={person.code}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-xs font-bold text-slate-400">
              {initials || "ID"}
            </span>
          )}
        </div>

        {/* Details Column */}
        <div
          style={{
            gap: `${config.rowGap}px`,
            fontSize: `${bodySize}px`,
          }}
          className="flex min-w-0 flex-1 flex-col leading-tight text-slate-900"
        >
          {config.showScholarNo && person.type === "student" && (
            <div className="flex items-center gap-1 truncate">
              {config.showIcons && (
                <BookOpen className="h-2.5 w-2.5 shrink-0 text-indigo-600" />
              )}
              <span className="font-semibold text-slate-600">Sch:</span>
              <span className="truncate font-mono font-bold text-slate-900">
                {scholarDisplay}
              </span>
            </div>
          )}

          {config.showAdmissionNo && (
            <div className="flex items-center gap-1 truncate">
              {config.showIcons && (
                <Hash className="h-2.5 w-2.5 shrink-0 text-slate-500" />
              )}
              <span className="font-semibold text-slate-600">
                {person.type === "teacher" ? "Emp:" : "Adm:"}
              </span>
              <span className="truncate font-mono font-bold text-slate-900">
                {person.code}
              </span>
            </div>
          )}

          {config.showFatherName && person.fatherName && (
            <div className="flex items-center gap-1 truncate">
              {config.showIcons && (
                <User className="h-2.5 w-2.5 shrink-0 text-slate-500" />
              )}
              <span className="font-semibold text-slate-600">F/N:</span>
              <span className="truncate font-semibold">{person.fatherName}</span>
            </div>
          )}

          {config.showDob && person.dob && (
            <div className="flex items-center gap-1 truncate">
              {config.showIcons && (
                <Calendar className="h-2.5 w-2.5 shrink-0 text-slate-500" />
              )}
              <span className="font-semibold text-slate-600">DOB:</span>
              <span className="font-semibold tabular-nums">
                {formatShortDate(person.dob)}
              </span>
            </div>
          )}

          {config.showPhone && person.phone && (
            <div className="flex items-center gap-1 truncate">
              {config.showIcons && (
                <Phone className="h-2.5 w-2.5 shrink-0 text-slate-500" />
              )}
              <span className="font-semibold tabular-nums">{person.phone}</span>
            </div>
          )}

          {config.showBloodGroup && person.bloodGroup && (
            <div className="flex items-center gap-1 truncate">
              {config.showIcons && (
                <Droplet className="h-2.5 w-2.5 shrink-0 text-rose-500" />
              )}
              <span className="font-semibold text-slate-600">BG:</span>
              <span className="font-bold text-rose-700">{person.bloodGroup}</span>
            </div>
          )}

          {config.showAddress && person.address && (
            <div className="flex items-start gap-1">
              {config.showIcons && (
                <MapPin className="mt-0.5 h-2.5 w-2.5 shrink-0 text-slate-500" />
              )}
              <span
                style={{ fontSize: `${Math.max(6.5, bodySize - 1)}px` }}
                className="line-clamp-2 text-slate-700"
              >
                {person.address}
              </span>
            </div>
          )}
        </div>

        {/* QR Code */}
        {config.showQr && (
          <div className="shrink-0 self-center">
            <QrCodeBadge value={qrPayload} size={44} />
          </div>
        )}
      </div>

      {/* Footer Band */}
      <div
        style={{
          backgroundColor: config.footerBg,
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
        className="relative flex shrink-0 items-center justify-between gap-2 px-2.5 py-1 text-[7.5px] font-medium text-white"
      >
        <span className="truncate opacity-95">
          {config.address || "School Campus"}
        </span>
        {config.phone && (
          <span className="shrink-0 font-mono tabular-nums opacity-95">
            {config.phone}
          </span>
        )}
      </div>
    </div>
  );
}
