export function RouteShimmerSkeleton({
  tabs = 0,
  kpis = 4,
}: {
  tabs?: number;
  kpis?: number;
}) {
  return (
    <div className="mx-auto max-w-7xl animate-pulse space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-64 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-slate-200/60 dark:bg-slate-800/70" />
        </div>
        <div className="h-9 w-36 rounded-xl bg-indigo-200/70 dark:bg-indigo-900/50" />
      </div>

      {tabs > 0 && (
        <div className="flex gap-2 overflow-hidden rounded-2xl border border-slate-200/70 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
          {Array.from({ length: tabs }).map((_, i) => (
            <div
              key={i}
              className="h-9 w-36 rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      )}

      {kpis > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: kpis }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl border border-slate-200/70 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mt-3 h-7 w-20 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="flex gap-2">
            <div className="h-8 w-24 rounded-lg bg-slate-100 dark:bg-slate-800" />
            <div className="h-8 w-24 rounded-lg bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="h-8 w-56 rounded-lg bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-center justify-between py-3">
              <div className="space-y-1.5">
                <div className="h-3.5 w-48 rounded bg-slate-200/80 dark:bg-slate-800" />
                <div className="h-2.5 w-32 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
              <div className="h-6 w-20 rounded-full bg-slate-100 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
