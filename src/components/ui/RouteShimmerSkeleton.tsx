export function RouteShimmerSkeleton({
  tabs = 0,
  kpis = 4,
}: {
  tabs?: number;
  kpis?: number;
}) {
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="skeleton-shimmer h-7 w-64 rounded-lg" />
          <div className="skeleton-shimmer h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="skeleton-shimmer h-9 w-36 rounded-lg" />
      </div>

      {tabs > 0 && (
        <div className="flex gap-2 overflow-hidden rounded-xl border border-[#E4E4E7] bg-white p-1.5 shadow-[var(--shadow-card)] dark:border-[#262626] dark:bg-[#121212]">
          {Array.from({ length: tabs }).map((_, i) => (
            <div
              key={i}
              className="skeleton-shimmer h-9 w-36 rounded-lg"
            />
          ))}
        </div>
      )}

      {kpis > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: kpis }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-[#E4E4E7] bg-white p-4 shadow-[var(--shadow-card)] dark:border-[#262626] dark:bg-[#121212]"
            >
              <div className="skeleton-shimmer h-3 w-24 rounded" />
              <div className="skeleton-shimmer mt-3 h-7 w-20 rounded-md" />
            </div>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-[var(--shadow-card)] dark:border-[#262626] dark:bg-[#121212]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] bg-[#FAFAFA] p-4 dark:border-[#262626] dark:bg-[#161616]">
          <div className="flex gap-2">
            <div className="skeleton-shimmer h-8 w-24 rounded-lg" />
            <div className="skeleton-shimmer h-8 w-24 rounded-lg" />
          </div>
          <div className="skeleton-shimmer h-8 w-56 rounded-lg" />
        </div>
        <div className="divide-y divide-[#E4E4E7] p-4 dark:divide-[#262626]">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-center justify-between py-3">
              <div className="space-y-1.5">
                <div className="skeleton-shimmer h-3.5 w-48 rounded" />
                <div className="skeleton-shimmer h-2.5 w-32 rounded" />
              </div>
              <div className="skeleton-shimmer h-6 w-20 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
