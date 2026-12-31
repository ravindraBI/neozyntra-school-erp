"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Printer,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { QrCodeBadge } from "@/components/id-cards/QrCodeBadge";
import { formatShortDate } from "@/components/super-admin/helpers";
import { toTitleCase } from "@/lib/format/text";
import { buildWhatsAppUrl } from "@/types/sprint4c";

interface PrintableNoticePayload {
  notice: {
    id: string;
    title: string;
    body: string;
    audience: string;
    class_label: string | null;
    priority: string;
    ref_no: string | null;
    expires_at: string | null;
    created_at: string;
  };
  school: {
    name: string;
    school_code: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  settings: {
    tagline: string | null;
    principal_signature_url: string | null;
    school_stamp_url: string | null;
    udise_code: string | null;
    short_name: string | null;
  };
  sessionName: string;
}

const DEVANAGARI_FONT_STACK =
  '"Noto Sans Devanagari", "Nirmala UI", "Mangal", "Kohinoor Devanagari", "Lohit Devanagari", "Inter", system-ui, -apple-system, sans-serif';

export function PrintableNoticeView({ id }: { id: string }) {
  const [data, setData] = useState<PrintableNoticePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/school/notices/${id}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Notice not found.");
        if (active) setData(json as PrintableNoticePayload);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load notice."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <AlertCircle className="mb-2 h-5 w-5" />
        <p className="text-sm font-semibold">{error}</p>
        <Link
          href="/dashboard/notices"
          className="mt-2 inline-block text-xs underline"
        >
          ← Back to Notices
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        Preparing official A4 notice PDF...
      </div>
    );
  }

  const { notice, school, settings, sessionName } = data;
  const noticeDateIso = notice.created_at.slice(0, 10);
  const noticeDateStr = formatShortDate(noticeDateIso);
  const refDisplay = notice.ref_no?.trim() || `NOT/${noticeDateIso}`;

  const audienceDisplay =
    notice.audience === "class" && notice.class_label
      ? `Class ${notice.class_label} (Students & Parents)`
      : notice.audience === "teachers"
        ? "All Teachers & Staff Members"
        : "All Parents, Students & Staff";

  const qrPayload = [
    school.school_code,
    refDisplay,
    noticeDateIso,
    notice.title.slice(0, 60),
  ].join(" | ");

  const whatsappText = [
    `📢 *${toTitleCase(school.name)}*`,
    `Ref: ${refDisplay} | Date: ${noticeDateStr}`,
    `*${notice.title}*`,
    `For: ${audienceDisplay}`,
    ``,
    notice.body,
    ``,
    `— Principal / School Administration`,
  ].join("\n");

  return (
    <div className="space-y-4">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>

      {/* Sticky Non-Print Top Bar */}
      <div
        data-app-chrome="true"
        className="sticky top-0 z-20 mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur print:hidden"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/dashboard/notices"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-900 sm:text-sm">
              {refDisplay} · {notice.title}
            </p>
            <p className="text-[11px] text-slate-500">
              Official A4 Letterhead · Hindi/Devanagari &amp; English Unicode Ready
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={buildWhatsAppUrl(null, whatsappText)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#15803D]"
          >
            <WhatsAppIcon className="h-3.5 w-3.5" /> Share on WhatsApp
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1120] px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Forced-White A4 Letterhead Sheet */}
      <article
        className="print-paper relative mx-auto w-full max-w-[210mm] rounded-lg border border-slate-300 bg-white text-slate-900 shadow-lg print:max-w-none print:rounded-none print:border-0 print:shadow-none"
        style={{
          fontFamily: DEVANAGARI_FONT_STACK,
          backgroundColor: "#ffffff",
          color: "#0f172a",
          colorScheme: "light",
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
      >
        <div className="relative flex min-h-[272mm] flex-col justify-between border-[2px] border-slate-900 bg-white p-8 print:min-h-[275mm] print:p-9">
          {/* Subtle Center Logo Watermark */}
          {school.logo_url && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={school.logo_url}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 object-contain opacity-[0.045]"
            />
          )}

          <div className="relative z-[1]">
            {/* Top Accreditation / Session Strip */}
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-1.5 text-[10.5px] font-semibold text-slate-700">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  School Code: <strong className="font-mono text-slate-900">{school.school_code}</strong>
                </span>
                {settings.udise_code && (
                  <span>
                    UDISE Code: <strong className="font-mono text-slate-900">{settings.udise_code}</strong>
                  </span>
                )}
              </div>
              <span>Academic Session: <strong className="text-slate-900">{sessionName || "—"}</strong></span>
            </div>

            {/* Letterhead Header */}
            <header className="flex items-center gap-4 border-b-[3px] border-double border-slate-900 pb-4">
              {school.logo_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={school.logo_url}
                  alt={school.name}
                  className="h-[78px] w-[78px] shrink-0 object-contain"
                />
              ) : (
                <div className="flex h-[78px] w-[78px] shrink-0 items-center justify-center rounded-xl bg-slate-900 text-2xl font-black text-white">
                  {(settings.short_name || school.name).slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="flex-1 text-center">
                <h1
                  className="text-2xl font-extrabold uppercase tracking-wide text-slate-900"
                  style={{ lineHeight: 1.3 }}
                >
                  {school.name}
                </h1>
                {settings.tagline && (
                  <p className="mt-0.5 text-[11.5px] font-medium italic text-slate-600">
                    {settings.tagline}
                  </p>
                )}
                {school.address && (
                  <p className="mt-1 text-[11.5px] font-medium text-slate-700">
                    {school.address}
                  </p>
                )}
                {(school.phone || school.email) && (
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {school.phone ? `Ph: ${school.phone}` : ""}
                    {school.phone && school.email ? "  |  " : ""}
                    {school.email ? `Email: ${school.email}` : ""}
                  </p>
                )}
              </div>
              <div className="hidden w-[78px] shrink-0 sm:block" />
            </header>

            {/* Ref No (Left) & Date (Right) */}
            <div className="mt-4 flex items-center justify-between text-[13px] font-bold text-slate-900">
              <p>
                Ref No.:{" "}
                <span className="font-mono font-bold text-slate-900">
                  {refDisplay}
                </span>
              </p>
              <p>
                Date:{" "}
                <span className="font-semibold text-slate-900">
                  {noticeDateStr}
                </span>
              </p>
            </div>

            {/* Centered Underlined NOTICE / सूचना Title */}
            <div className="my-7 text-center">
              <h2
                className="inline-block border-b-[2.5px] border-slate-900 px-3 pb-1 text-xl font-extrabold tracking-wider text-slate-900"
                style={{ lineHeight: 1.5 }}
              >
                NOTICE / सूचना
              </h2>
              {notice.priority !== "normal" && (
                <div className="mt-2">
                  <span
                    className={`inline-block rounded-full border px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-widest ${
                      notice.priority === "urgent"
                        ? "border-rose-700 bg-rose-50 text-rose-800"
                        : "border-amber-600 bg-amber-50 text-amber-800"
                    }`}
                  >
                    {notice.priority === "urgent" ? "URGENT / अति आवश्यक" : "IMPORTANT / महत्वपूर्ण"}
                  </span>
                </div>
              )}
            </div>

            {/* Subject & Audience Meta Box */}
            <div className="mb-6 space-y-1.5 rounded-md border border-slate-300 bg-slate-50 px-4 py-3 text-[13px]">
              <p style={{ lineHeight: 1.7 }}>
                <strong className="text-slate-900">Subject / विषय: </strong>
                <span className="font-bold text-slate-900">{notice.title}</span>
              </p>
              <p className="text-[12px] text-slate-700">
                <strong className="text-slate-900">Circulation / प्रसारण: </strong>
                {audienceDisplay}
                {notice.expires_at && (
                  <span className="ml-3 text-slate-600">
                    (Valid till: <strong>{formatShortDate(notice.expires_at)}</strong>)
                  </span>
                )}
              </p>
            </div>

            {/* Notice Body — Devanagari & English Safe Line-Height */}
            <div
              className="whitespace-pre-line px-1 text-[15px] text-slate-900"
              style={{ lineHeight: 1.95 }}
            >
              {notice.body}
            </div>
          </div>

          {/* Official Footer with Verification QR + Principal Signature & Stamp */}
          <div className="relative z-[1] mt-12 border-t-[1.5px] border-slate-800 pt-5">
            <div className="flex items-end justify-between gap-4">
              {/* Scannable QR Verification */}
              <div className="flex items-center gap-3">
                <QrCodeBadge value={qrPayload} size={74} />
                <div className="text-[9.5px] leading-relaxed text-slate-600">
                  <p className="font-bold uppercase tracking-wider text-slate-900">
                    Official Verification QR
                  </p>
                  <p className="font-mono text-[9px] text-slate-700">
                    {school.school_code} · {refDisplay}
                  </p>
                  <p>Issued: {noticeDateStr}</p>
                  {notice.expires_at && (
                    <p>Valid Till: {formatShortDate(notice.expires_at)}</p>
                  )}
                </div>
              </div>

              {/* Principal Seal & Signature */}
              <div className="flex flex-col items-center text-center">
                <div className="flex h-[74px] w-48 items-end justify-center gap-2 pb-1">
                  {settings.school_stamp_url && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={settings.school_stamp_url}
                      alt="School Stamp"
                      className="h-[68px] w-[68px] object-contain opacity-90"
                    />
                  )}
                  {settings.principal_signature_url && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={settings.principal_signature_url}
                      alt="Principal Signature"
                      className="max-h-[58px] max-w-[116px] object-contain"
                    />
                  )}
                </div>
                <div className="w-48 border-t border-slate-800 pt-1 text-[11.5px] font-bold text-slate-900">
                  Principal / प्रधानाचार्य
                  <span className="block text-[9.5px] font-medium text-slate-600">
                    {school.name}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
