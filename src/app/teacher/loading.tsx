export default function TeacherLoading() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-6 w-44 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-3.5 w-36 rounded bg-slate-200/70 dark:bg-slate-800/70" />
        </div>
        <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="h-28 rounded-3xl border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900" />
      <div className="grid grid-cols-2 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-slate-200/60 dark:bg-slate-800/70"
          />
        ))}
      </div>
      <div className="flex justify-between px-2">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-12 w-12 rounded-full bg-slate-200/80 dark:bg-slate-800"
          />
        ))}
      </div>
      <div className="space-y-2.5">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-20 rounded-2xl border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900"
          />
        ))}
      </div>
    </div>
  );
}
