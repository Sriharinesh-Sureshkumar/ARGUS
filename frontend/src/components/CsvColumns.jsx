const COLUMNS = [
  ['player_id', 'A name or number for the player'],
  ['peak_yaw_delta', 'Largest sideways aim snap in one tick, in degrees'],
  ['peak_pitch_delta', 'Largest up or down aim snap in one tick, in degrees'],
  ['mean_yaw_delta', 'Average sideways aim movement per tick, in degrees'],
  ['snap_count', 'Sudden aim snaps in a fight'],
  ['min_cv_yaw', 'Closest sideways distance to the target, in degrees'],
  ['min_cv_pitch', 'Closest up or down distance to the target, in degrees'],
  ['cv_yaw_std', 'How much the sideways distance to the target varied'],
  ['cv_pitch_std', 'How much the up or down distance to the target varied'],
  ['fire_on_target_rate', 'Share of shots fired while aimed within 5\u00b0 of the target'],
  ['yaw_jerk', 'How abruptly the aim speed changed'],
  ['engagement_firing_rate', 'Share of the fight spent firing'],
]

// The columns an uploaded CSV needs.
export default function CsvColumns() {
  return (
    <dl className="overflow-hidden rounded-md border border-line">
      {COLUMNS.map(([name, meaning]) => (
        <div key={name} className="gap-4 border-b border-line bg-surface px-3 py-2 last:border-0 lg:flex">
          <dt className="shrink-0 font-mono text-content lg:w-60">{name}</dt>
          <dd className="text-content-muted">{meaning}</dd>
        </div>
      ))}
    </dl>
  )
}
