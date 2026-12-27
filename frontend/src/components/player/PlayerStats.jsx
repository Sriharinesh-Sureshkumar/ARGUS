import StatTiles from '../StatTiles.jsx'

const percent = (value) => `${Math.round(value * 100)}%`

// Real measurements over the player's recorded fights, in plain words.
const STATS = [
  { name: 'fire_on_target_rate', label: 'Shots near target', note: 'aimed within 5\u00b0', format: percent },
  { name: 'peak_yaw_delta', label: 'Fastest flick', note: 'in one tick', format: (v) => `${v.toFixed(1)}\u00b0` },
  { name: 'snap_count', label: 'Aim snaps', note: 'average per fight', format: (v) => v.toFixed(1) },
  { name: 'engagement_firing_rate', label: 'Time firing', note: 'share of the fight', format: percent },
]

// values is null while they load.
export default function PlayerStats({ values, className }) {
  const stats = STATS.map(({ name, label, note, format }) => ({ label, note, value: values ? format(values[name]) : null }))
  return <StatTiles stats={stats} className={className} />
}
