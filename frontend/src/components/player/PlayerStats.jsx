const percent = (value) => `${Math.round(value * 100)}%`

// Real measurements over the player's recorded fights, in plain words.
const STATS = [
  { name: 'fire_on_target_rate', label: 'Shots near target', note: 'aimed within 5\u00b0', format: percent },
  { name: 'peak_yaw_delta', label: 'Fastest flick', note: 'in one tick', format: (v) => `${v.toFixed(1)}\u00b0` },
  { name: 'snap_count', label: 'Aim snaps', note: 'average per fight', format: (v) => v.toFixed(1) },
  { name: 'engagement_firing_rate', label: 'Time firing', note: 'share of the fight', format: percent },
]

export default function PlayerStats({ values, className = '' }) {
  return (
    <dl className={`grid gap-px overflow-hidden rounded-md border border-line bg-line ${className}`}>
      {STATS.map(({ name, label, note, format }) => (
        <div key={name} className="bg-surface px-3 py-2.5">
          <dt className="text-sm text-content-muted">{label}</dt>
          <dd>
            <span key={values[name]} className="stat-in block font-mono text-2xl font-semibold text-content">
              {format(values[name])}
            </span>
            <span className="text-xs text-content-muted">{note}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
