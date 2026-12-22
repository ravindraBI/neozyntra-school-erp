export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-[1400px] animate-pulse space-y-5">
      {/* Greeting header skeleton */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-60 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-4 w-72 max-w-full rounded-lg bg-slate-200/60 dark:bg-slate-800/70" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-9 w-36 rounded-xl bg-indigo-200/70 dark:bg-indigo-900/50" />
        </div>
      </div>

      {/* Bento KPI grid skeleton */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="h-28 rounded-3xl bg-indigo-500/25 p-5 dark:bg-indigo-900/40" />
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl border border-slate-200/70 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="mt-4 h-7 w-16 rounded-lg bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>

      {/* Charts skeleton */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="h-72 rounded-3xl border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-8" />
        <div className="h-72 rounded-3xl border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-4" />
      </div>
    </div>
  );
}
