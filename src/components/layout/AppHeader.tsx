import { GraduationCap } from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";

interface AppHeaderProps {
  badgeLabel: string;
  badgeTone?: "indigo" | "emerald" | "amber" | "rose";
  showLogout?: boolean;
  maxWidthClass?: string;
}

const BADGE_STYLES: Record<NonNullable<AppHeaderProps["badgeTone"]>, string> = {
  indigo: "border-indigo-400/30 bg-indigo-500/15 text-indigo-200",
  emerald: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
  amber: "border-amber-400/30 bg-amber-500/15 text-amber-200",
  rose: "border-rose-400/30 bg-rose-500/15 text-rose-200",
};

export function AppHeader({
  badgeLabel,
  badgeTone = "indigo",
  showLogout = true,
  maxWidthClass = "max-w-5xl",
}: AppHeaderProps) {
  return (
    <header className="border-b border-slate-800 bg-[#0F172A] text-white">
      <div
        className={`mx-auto flex ${maxWidthClass} items-center justify-between gap-4 px-4 py-3.5 sm:px-6`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300 ring-1 ring-inset ring-indigo-400/30">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="truncate text-sm font-semibold tracking-tight sm:text-base">
              NeoZyntra School ERP
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide ${BADGE_STYLES[badgeTone]}`}
            >
              {badgeLabel}
            </span>
          </div>
        </div>

        {showLogout && <LogoutButton variant="dark" />}
      </div>
    </header>
  );
}
