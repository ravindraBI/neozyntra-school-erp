"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  GraduationCap,
  IndianRupee,
  Layers,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";
import { toTitleCase } from "@/lib/format/text";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import type { PlatformSettings } from "@/types/platform";
import type {
  SchoolDirectoryItem,
  SchoolsListResponse,
} from "@/types/super-admin";
import { BillingRenewalsTab } from "./BillingRenewalsTab";
import { BroadcastSecurityTab } from "./BroadcastSecurityTab";
import { ConfirmStatusModal } from "./ConfirmStatusModal";
import { EditSchoolModal } from "./EditSchoolModal";
import { OnboardSchoolModal } from "./OnboardSchoolModal";
import { PlansCatalogTab } from "./PlansCatalogTab";
import { PlatformAboutSettingsTab } from "./PlatformAboutSettingsTab";
import { RenewPaymentModal } from "./RenewPaymentModal";
import { ResetPasswordModal } from "./ResetPasswordModal";
import { SchoolsOverviewTab } from "./SchoolsOverviewTab";

type SuperAdminTab = "overview" | "billing" | "plans" | "about" | "security";

interface SuperAdminWorkspaceProps {
  initialSchoolsData: SchoolsListResponse;
  initialPlatformSettings: PlatformSettings;
  superAdminName: string;
  superAdminEmail: string;
}

interface NoticeBanner {
  tone: "success" | "warning" | "error";
  message: string;
}

const NAV_ITEMS: {
  key: SuperAdminTab;
  label: string;
  shortLabel: string;
  icon: typeof Building2;
}[] = [
  {
    key: "overview",
    label: "Overview & Schools",
    shortLabel: "Schools",
    icon: Building2,
  },
  {
    key: "billing",
    label: "Billing & Renewals",
    shortLabel: "Billing",
    icon: IndianRupee,
  },
  {
    key: "plans",
    label: "Plans & Limits",
    shortLabel: "Plans",
    icon: Layers,
  },
  {
    key: "about",
    label: "About, Support & App",
    shortLabel: "App Info",
    icon: Smartphone,
  },
  {
    key: "security",
    label: "Broadcast & Security",
    shortLabel: "Security",
    icon: ShieldCheck,
  },
];

export function SuperAdminWorkspace({
  initialSchoolsData,
  initialPlatformSettings,
  superAdminName,
  superAdminEmail,
}: SuperAdminWorkspaceProps) {
  const router = useRouter();
  const { mutate: globalMutate } = useSWRConfig();
  const { resolvedTheme, toggleLightDark } = useTheme();

  const [activeTab, setActiveTab] = useState<SuperAdminTab>("overview");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);

  const [onboardOpen, setOnboardOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewSchool, setRenewSchool] = useState<SchoolDirectoryItem | null>(
    null
  );
  const [editingSchool, setEditingSchool] =
    useState<SchoolDirectoryItem | null>(null);
  const [resettingSchool, setResettingSchool] =
    useState<SchoolDirectoryItem | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    school: SchoolDirectoryItem;
    nextStatus: "suspended" | "active";
  } | null>(null);

  const {
    data: schoolsData,
    isValidating: schoolsRefreshing,
    mutate: mutateSchools,
  } = useSWR<SchoolsListResponse>("/api/super-admin/schools", {
    fallbackData: initialSchoolsData,
  });

  const { data: settingsRes, mutate: mutateSettings } = useSWR<{
    settings: PlatformSettings;
  }>("/api/super-admin/platform-settings", {
    fallbackData: { settings: initialPlatformSettings },
  });

  const schools = schoolsData?.schools ?? initialSchoolsData.schools;
  const summary = schoolsData?.summary ?? initialSchoolsData.summary;
  const today = schoolsData?.today ?? initialSchoolsData.today;
  const platformSettings = settingsRes?.settings ?? initialPlatformSettings;

  function showNotice(
    tone: NoticeBanner["tone"],
    message: string,
    auditWarning?: string
  ) {
    if (auditWarning) {
      setNotice({ tone: "warning", message: `${message} ${auditWarning}` });
    } else {
      setNotice({ tone, message });
    }
  }

  async function handleRefreshAll() {
    await Promise.all([
      mutateSchools(),
      mutateSettings(),
      globalMutate(
        (key) => typeof key === "string" && key.startsWith("/api/super-admin/")
      ),
    ]);
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const { confirmAndPrepareOfflineLogout } = await import(
        "@/lib/offline/logout"
      );
      const ok = await confirmAndPrepareOfflineLogout();
      if (!ok) return;
      const supabase = createBrowserSupabase();
      await supabase.auth.signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  function handleSettingsSaved(next: PlatformSettings, msg: string) {
    mutateSettings({ settings: next }, { revalidate: false });
    showNotice("success", msg);
  }

  const renderSidebarContent = (onPicked?: () => void) => (
    <div className="flex h-full flex-col border-r border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#0F172A]">
      {/* Brand Header */}
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3B5BFD] to-[#5B4DF7] text-white shadow-md shadow-indigo-500/25">
          <GraduationCap className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
            NeoZyntra
          </p>
          <span className="inline-flex rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#3B5BFD] dark:bg-indigo-500/15 dark:text-indigo-300">
            Super Admin
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="sidebar-scroll flex-1 space-y-1 overflow-y-auto px-3 py-2">
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
          Control Room
        </p>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveTab(item.key);
                onPicked?.();
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition ${
                active
                  ? "bg-gradient-to-r from-[#3B5BFD] to-[#4F46E5] text-white shadow-md shadow-indigo-500/25"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Platform Summary Card */}
      <div className="p-3">
        <div className="rounded-2xl bg-gradient-to-br from-[#0B1120] to-[#1E1B4B] p-4 text-white shadow-lg">
          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
            {platformSettings.company_name}
          </p>
          <p className="mt-1 text-xs font-bold tabular-nums text-white">
            {summary.total} Schools · {summary.totalStudents.toLocaleString("en-IN")} Students
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-300">
            {platformSettings.app_version} · APK {platformSettings.apk_version}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{loggingOut ? "Signing out..." : "Sign Out"}</span>
          </button>
        </div>
      </div>
    </div>
  );

  const activeNavMeta =
    NAV_ITEMS.find((i) => i.key === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-[#F4F6FB] dark:bg-[#090D16]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transform shadow-2xl transition-transform duration-200 lg:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close menu"
          className="absolute right-3 top-5 z-10 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <X className="h-5 w-5" />
        </button>
        {renderSidebarContent(() => setDrawerOpen(false))}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Crisp Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-xl dark:border-slate-800 dark:bg-[#0F172A]/85 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-lg">
                {activeNavMeta.label}
              </h1>
              <p className="hidden truncate text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:block">
                Signed in as {toTitleCase(superAdminName)}
                {superAdminEmail ? ` · ${superAdminEmail}` : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={schoolsRefreshing}
              title="Refresh data"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  schoolsRefreshing ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={toggleLightDark}
              aria-label="Toggle light/dark theme"
              title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="hidden h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 space-y-5 px-4 py-5 pb-24 sm:px-6 lg:px-7 lg:pb-8">
          {notice && (
            <div
              role={notice.tone === "error" ? "alert" : "status"}
              className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
                notice.tone === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-200"
                  : notice.tone === "warning"
                    ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-200"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-200"
              }`}
            >
              <div className="flex items-start gap-2">
                {notice.tone === "error" ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : notice.tone === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <p>{notice.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss"
                className="rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === "overview" && (
            <SchoolsOverviewTab
              schools={schools}
              summary={summary}
              planCatalog={platformSettings.plan_catalog}
              onOnboard={() => setOnboardOpen(true)}
              onRenew={(school) => {
                setRenewSchool(school);
                setRenewOpen(true);
              }}
              onEdit={(school) => setEditingSchool(school)}
              onToggleStatus={(school, nextStatus) =>
                setStatusTarget({ school, nextStatus })
              }
              onResetPassword={(school) => setResettingSchool(school)}
              onViewBilling={() => setActiveTab("billing")}
            />
          )}

          {activeTab === "billing" && (
            <BillingRenewalsTab
              schools={schools}
              onRecordPayment={() => {
                setRenewSchool(null);
                setRenewOpen(true);
              }}
            />
          )}

          {activeTab === "plans" && (
            <PlansCatalogTab
              settings={platformSettings}
              onSaved={handleSettingsSaved}
              onError={(msg) => showNotice("error", msg)}
            />
          )}

          {activeTab === "about" && (
            <PlatformAboutSettingsTab
              settings={platformSettings}
              onSaved={handleSettingsSaved}
              onError={(msg) => showNotice("error", msg)}
            />
          )}

          {activeTab === "security" && (
            <BroadcastSecurityTab
              settings={platformSettings}
              schools={schools}
              onSaved={handleSettingsSaved}
              onError={(msg) => showNotice("error", msg)}
              onSuccessMsg={(msg) => showNotice("success", msg)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Super Admin Mobile Navigation"
        className="fixed inset-x-3 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-around rounded-3xl border border-slate-200/80 bg-white/95 px-1.5 py-2 shadow-xl shadow-slate-900/10 backdrop-blur-xl dark:border-slate-800 dark:bg-[#0F172A]/95 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[10px] font-bold transition ${
                active
                  ? "text-[#3B5BFD] dark:text-indigo-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <OnboardSchoolModal
        open={onboardOpen}
        today={today}
        planCatalog={platformSettings.plan_catalog}
        onClose={() => setOnboardOpen(false)}
        onSuccess={async (newSchool, auditWarning) => {
          showNotice(
            "success",
            `Onboarded ${toTitleCase(newSchool.name)} (${newSchool.school_code}).`,
            auditWarning
          );
          await mutateSchools();
        }}
      />

      <RenewPaymentModal
        open={renewOpen}
        schools={schools}
        preselectedSchool={renewSchool}
        planCatalog={platformSettings.plan_catalog}
        today={today}
        onClose={() => setRenewOpen(false)}
        onSaved={async (msg, auditWarning) => {
          showNotice("success", msg, auditWarning);
          await Promise.all([
            mutateSchools(),
            globalMutate(
              (key) =>
                typeof key === "string" &&
                key.startsWith("/api/super-admin/payments")
            ),
          ]);
        }}
      />

      <EditSchoolModal
        school={editingSchool}
        today={today}
        onClose={() => setEditingSchool(null)}
        onSaved={async (msg, auditWarning) => {
          showNotice("success", msg, auditWarning);
          await mutateSchools();
        }}
      />

      <ResetPasswordModal
        school={resettingSchool}
        onClose={() => setResettingSchool(null)}
        onSuccess={(msg, auditWarning) => {
          showNotice("success", msg, auditWarning);
        }}
      />

      <ConfirmStatusModal
        school={statusTarget?.school ?? null}
        targetStatus={statusTarget?.nextStatus ?? null}
        today={today}
        onClose={() => setStatusTarget(null)}
        onEditInstead={(school) => setEditingSchool(school)}
        onConfirmed={async (msg, auditWarning) => {
          showNotice("success", msg, auditWarning);
          await mutateSchools();
        }}
      />
    </div>
  );
}
