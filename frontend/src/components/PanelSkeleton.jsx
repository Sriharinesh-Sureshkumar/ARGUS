// Loading state for every page that uses SplitPanel.
export default function PanelSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="skeleton-shimmer h-10 w-64 max-w-full rounded-md" />
      <div className="skeleton-shimmer mt-3 mb-6 h-5 w-96 max-w-full rounded-sm" />
      <div className="grid overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-3 border-b border-line p-5 md:border-r md:border-b-0">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="skeleton-shimmer h-9 rounded-md" />
          ))}
        </div>
        <div className="bg-table-header p-5">
          <div className="skeleton-shimmer h-8 w-48 rounded-md" />
          <div className="mt-5 flex flex-wrap gap-5">
            <div className="skeleton-shimmer h-48 w-48 rounded-full" />
            <div className="skeleton-shimmer h-48 min-w-48 flex-1 rounded-md" />
          </div>
          <div className="skeleton-shimmer mt-6 h-40 rounded-md" />
        </div>
      </div>
    </div>
  )
}
