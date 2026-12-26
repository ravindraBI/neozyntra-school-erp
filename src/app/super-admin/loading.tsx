export default function SuperAdminLoading() {
  return (
    <div className="flex min-h-screen bg-[#F4F6FB] dark:bg-[#090D16]">
      <div className="hidden w-64 shrink-0 border-r border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#0F172A] lg:block">
        <div className="animate-pulse space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-indigo-500/25" />
            <div className="space-y-1.5">
              <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-16 rounded bg-indigo-100 dark:bg-indigo-900/40" />
            </div>
          </div>
          <div className="space-y-2 pt-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800/70"
              />
            ))}
          </div>
        </div>
      </div>
      <div className="flex-1 animate-pulse p-6">
        <div className="mx-auto max-w-7xl space-y-5">
          <div className="flex items-center justify-between">
            <div className="h-7 w-56 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-9 w-36 rounded-xl bg-indigo-200/70 dark:bg-indigo-900/50" />
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 rounded-2xl border border-slate-200/70 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
          <div className="h-96 rounded-2xl border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      </div>
    </div>
  );
}
