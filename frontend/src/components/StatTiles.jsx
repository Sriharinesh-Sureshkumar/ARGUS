// A row of plain numbers. stats: [{ label, value, note }]; value null shows a
// loading bar.
export default function StatTiles({ stats, className = '' }) {
  return (
    <dl className={`grid gap-px overflow-hidden rounded-md border border-line bg-line ${className}`}>
      {stats.map(({ label, value, note }) => (
        <div key={label} className="bg-surface px-3 py-2.5">
          <dt className="text-sm text-content-muted">{label}</dt>
          <dd>
            {value === null ? (
              <span className="skeleton-shimmer my-1 block h-7 w-16 rounded-sm" />
            ) : (
              <span key={value} className="stat-in block font-mono text-2xl font-semibold text-content">
                {value}
              </span>
            )}
            {note && <span className="text-xs text-content-muted">{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
