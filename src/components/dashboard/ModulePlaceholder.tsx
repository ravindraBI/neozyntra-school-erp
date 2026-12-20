import Link from "next/link";
import { ArrowLeft, Clock, FileSpreadsheet, Settings } from "lucide-react";

interface ModulePlaceholderProps {
  title: string;
  phase: "Phase 2" | "Phase 3" | "Phase 4";
  description: string;
  highlights: string[];
}

export function ModulePlaceholder({
  title,
  phase,
  description,
  highlights,
}: ModulePlaceholderProps) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col items-start gap-4">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Clock className="h-3.5 w-3.5" />
            <span>Module Coming in {phase}</span>
          </span>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {title}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              {description}
            </p>
          </div>

          <div className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Planned Capabilities
            </p>
            <ul className="mt-2.5 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
              {highlights.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Dashboard</span>
            </Link>
            <Link
              href="/dashboard/settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Settings className="h-4 w-4 text-slate-500" />
              <span>School Settings</span>
            </Link>
            <Link
              href="/dashboard/import"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              <span>Bulk Import</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
