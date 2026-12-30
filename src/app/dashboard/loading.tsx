export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Greeting header skeleton */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="skeleton-shimmer h-7 w-60 rounded-lg" />
          <div className="skeleton-shimmer h-4 w-72 max-w-full rounded-md" />
        </div>
        <div className="flex gap-2">
          <div className="skeleton-shimmer h-9 w-28 rounded-lg" />
          <div className="skeleton-shimmer h-9 w-36 rounded-lg" />
        </div>
      </div>

      {/* Bento KPI grid skeleton */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-[#E4E4E7] bg-white p-4 shadow-[var(--shadow-card)] dark:border-[#262626] dark:bg-[#121212]"
          >
            <div className="flex items-center justify-between">
              <div className="skeleton-shimmer h-3 w-20 rounded" />
              <div className="skeleton-shimmer h-8 w-8 rounded-lg" />
            </div>
            <div className="skeleton-shimmer mt-4 h-7 w-16 rounded-md" />
          </div>
        ))}
      </div>

      {/* Charts skeleton */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="skeleton-shimmer h-72 rounded-xl border border-[#E4E4E7] dark:border-[#262626] lg:col-span-8" />
        <div className="skeleton-shimmer h-72 rounded-xl border border-[#E4E4E7] dark:border-[#262626] lg:col-span-4" />
      </div>
    </div>
  );
}
