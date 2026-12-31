"use client";

import { useEffect, useState } from "react";
import {
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  DEFAULT_APK_DOWNLOAD_URL,
  DEFAULT_CHANGELOG,
  normalizeWhatsAppDigits,
  type ChangelogEntry,
  type PlatformSettings,
} from "@/types/platform";

interface PlatformAboutSettingsTabProps {
  settings: PlatformSettings;
  onSaved: (next: PlatformSettings, msg: string) => void;
  onError: (msg: string) => void;
}

export function PlatformAboutSettingsTab({
  settings,
  onSaved,
  onError,
}: PlatformAboutSettingsTabProps) {
  const [brandName, setBrandName] = useState(settings.brand_name);
  const [companyName, setCompanyName] = useState(settings.company_name);
  const [tagline, setTagline] = useState(settings.tagline);
  const [officeAddress, setOfficeAddress] = useState(settings.office_address);
  const [websiteUrl, setWebsiteUrl] = useState(settings.website_url);

  const [supportWhatsapp, setSupportWhatsapp] = useState(
    settings.support_whatsapp
  );
  const [supportPhone, setSupportPhone] = useState(settings.support_phone);
  const [supportEmail, setSupportEmail] = useState(settings.support_email);

  const [appVersion, setAppVersion] = useState(settings.app_version);
  const [apkVersion, setApkVersion] = useState(settings.apk_version);
  const [apkDownloadUrl, setApkDownloadUrl] = useState(
    settings.apk_download_url || DEFAULT_APK_DOWNLOAD_URL
  );
  const [changelog, setChangelog] = useState<ChangelogEntry[]>(
    settings.changelog.length > 0 ? settings.changelog : DEFAULT_CHANGELOG
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBrandName(settings.brand_name);
    setCompanyName(settings.company_name);
    setTagline(settings.tagline);
    setOfficeAddress(settings.office_address);
    setWebsiteUrl(settings.website_url);
    setSupportWhatsapp(settings.support_whatsapp);
    setSupportPhone(settings.support_phone);
    setSupportEmail(settings.support_email);
    setAppVersion(settings.app_version);
    setApkVersion(settings.apk_version);
    setApkDownloadUrl(settings.apk_download_url || DEFAULT_APK_DOWNLOAD_URL);
    setChangelog(
      settings.changelog.length > 0 ? settings.changelog : DEFAULT_CHANGELOG
    );
  }, [settings]);

  function addRelease() {
    setChangelog((prev) => [
      { version: "v2.6", date: "Dec 2026", items: [""] },
      ...prev,
    ]);
  }

  function removeRelease(idx: number) {
    setChangelog((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateReleaseField(
    idx: number,
    field: "version" | "date",
    val: string
  ) {
    setChangelog((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r))
    );
  }

  function updateReleaseNote(rIdx: number, nIdx: number, val: string) {
    setChangelog((prev) =>
      prev.map((r, i) =>
        i === rIdx
          ? { ...r, items: r.items.map((it, j) => (j === nIdx ? val : it)) }
          : r
      )
    );
  }

  function addReleaseNote(rIdx: number) {
    setChangelog((prev) =>
      prev.map((r, i) => (i === rIdx ? { ...r, items: [...r.items, ""] } : r))
    );
  }

  function removeReleaseNote(rIdx: number, nIdx: number) {
    setChangelog((prev) =>
      prev.map((r, i) =>
        i === rIdx ? { ...r, items: r.items.filter((_, j) => j !== nIdx) } : r
      )
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanedChangelog = changelog
        .map((c) => ({
          version: c.version.trim(),
          date: c.date.trim() || "Latest",
          items: c.items.map((i) => i.trim()).filter(Boolean),
        }))
        .filter((c) => c.version && c.items.length > 0);

      const res = await fetch("/api/super-admin/platform-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brand_name: brandName.trim(),
          company_name: companyName.trim(),
          tagline: tagline.trim(),
          office_address: officeAddress.trim(),
          website_url: websiteUrl.trim(),
          support_whatsapp: supportWhatsapp.trim(),
          support_phone: supportPhone.trim(),
          support_email: supportEmail.trim(),
          app_version: appVersion.trim(),
          apk_version: apkVersion.trim(),
          apk_download_url: apkDownloadUrl.trim(),
          changelog: cleanedChangelog,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        settings?: PlatformSettings;
        error?: string;
      };
      if (!res.ok || !payload.settings) {
        onError(payload.error || "Failed to save platform settings.");
        return;
      }
      onSaved(
        payload.settings,
        "About, Support & App settings synced live across /download, /dashboard/about & lock screens."
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setSaving(false);
    }
  }

  const previewWaDigits = normalizeWhatsAppDigits(supportWhatsapp);

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            About, Support &amp; App Distribution
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Changes sync automatically to every school&apos;s About page, `/download`, and expired lock screen.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 disabled:opacity-70"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save &amp; Sync Live
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-5 xl:col-span-8">
          {/* Brand & Company */}
          <section className="erp-card space-y-4 rounded-2xl p-5">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Brand &amp; Company Identity
            </h3>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Brand Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Company Name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tagline
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Website URL
                </label>
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://neozyntra.com"
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Office Address
                </label>
                <input
                  type="text"
                  value={officeAddress}
                  onChange={(e) => setOfficeAddress(e.target.value)}
                  placeholder="City, State, India"
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
          </section>

          {/* Official Support Contacts */}
          <section className="erp-card space-y-4 rounded-2xl p-5">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Official Support Contacts
            </h3>
            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Support WhatsApp Number
                </label>
                <input
                  type="tel"
                  value={supportWhatsapp}
                  onChange={(e) => setSupportWhatsapp(e.target.value)}
                  placeholder="9876543210 or +91..."
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums text-slate-900"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  10 digits auto-prefix +91 for wa.me links.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Support Call Number
                </label>
                <input
                  type="tel"
                  value={supportPhone}
                  onChange={(e) => setSupportPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Support Email
                </label>
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  placeholder="support@neozyntra.com"
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
          </section>

          {/* Android App & Version Control */}
          <section className="erp-card space-y-4 rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#3B5BFD]" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Android App &amp; Version Control
              </h3>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Web ERP Version
                </label>
                <input
                  type="text"
                  value={appVersion}
                  onChange={(e) => setAppVersion(e.target.value)}
                  placeholder="v2.5 (Production)"
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Android APK Version
                </label>
                <input
                  type="text"
                  value={apkVersion}
                  onChange={(e) => setApkVersion(e.target.value)}
                  placeholder="v1.0.0"
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Direct APK Download URL (GitHub Release link)
                </label>
                <input
                  type="url"
                  value={apkDownloadUrl}
                  onChange={(e) => setApkDownloadUrl(e.target.value)}
                  placeholder={DEFAULT_APK_DOWNLOAD_URL}
                  className="block w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>
            </div>
          </section>

          {/* Dynamic Changelog Editor */}
          <section className="erp-card space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  What&apos;s New / Changelog Editor
                </h3>
              </div>
              <button
                type="button"
                onClick={addRelease}
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-bold text-[#3B5BFD] hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Release
              </button>
            </div>

            <div className="space-y-4">
              {changelog.map((rel, rIdx) => (
                <div
                  key={rIdx}
                  className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/50"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={rel.version}
                      onChange={(e) =>
                        updateReleaseField(rIdx, "version", e.target.value)
                      }
                      placeholder="v2.6"
                      className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                    />
                    <input
                      type="text"
                      value={rel.date}
                      onChange={(e) =>
                        updateReleaseField(rIdx, "date", e.target.value)
                      }
                      placeholder="Dec 2026"
                      className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => addReleaseNote(rIdx)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#3B5BFD] hover:bg-indigo-50"
                    >
                      <Plus className="h-3 w-3" />
                      Note
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRelease(rIdx)}
                      aria-label="Remove release"
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {rel.items.map((note, nIdx) => (
                      <div key={nIdx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={note}
                          onChange={(e) =>
                            updateReleaseNote(rIdx, nIdx, e.target.value)
                          }
                          placeholder="Release highlight..."
                          className="block flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => removeReleaseNote(rIdx, nIdx)}
                          className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Sticky Live Preview */}
        <aside className="xl:col-span-4">
          <div className="erp-card sticky top-20 space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Live School Support Card Preview
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                {apkVersion || "v1.0.0"}
              </span>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-[#0B1120] via-[#0F172A] to-[#1E1B4B] p-4 text-white">
              <p className="text-sm font-extrabold">{brandName || "NeoZyntra School ERP"}</p>
              <p className="mt-0.5 text-[11px] text-indigo-200">
                {appVersion || "v2.5 (Production)"}
              </p>
              <p className="mt-2 text-[11px] text-slate-300">
                {tagline || "Complete Multi-Tenant School Management System"}
              </p>
            </div>

            <div className="space-y-2.5">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {companyName || "NeoZyntra Tech Solution"}
                </p>
                {officeAddress && (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                    <MapPin className="h-3 w-3 shrink-0" />
                    {officeAddress}
                  </p>
                )}
                {websiteUrl && (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-indigo-600">
                    <Globe className="h-3 w-3 shrink-0" />
                    {websiteUrl}
                  </p>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div
                  className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 font-bold ${
                    previewWaDigits
                      ? "bg-[#16A34A] text-white"
                      : "bg-slate-100 text-slate-400"
                  }`}
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  {previewWaDigits
                    ? `WhatsApp: +${previewWaDigits}`
                    : "WhatsApp not set yet"}
                </div>

                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700">
                  <Mail className="h-3.5 w-3.5 text-indigo-600" />
                  {supportEmail || "Email not set yet"}
                </div>

                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700">
                  <Phone className="h-3.5 w-3.5 text-sky-600" />
                  {supportPhone || "Phone not set yet"}
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}
