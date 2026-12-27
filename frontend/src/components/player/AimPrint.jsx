import { getAimShares } from '../../lib/aimShares.js'
import { getClusterStyle } from '../../lib/clusters.js'

const LABELS = {
  peak_yaw_delta: 'Fastest sideways flick',
  peak_pitch_delta: 'Fastest up-down flick',
  mean_yaw_delta: 'Average sideways movement',
  snap_count: 'Sudden snaps',
  min_cv_yaw: 'Closest sideways distance to target',
  min_cv_pitch: 'Closest up-down distance to target',
  cv_yaw_std: 'Sideways distance spread',
  cv_pitch_std: 'Up-down distance spread',
  fire_on_target_rate: 'Shots near target',
  yaw_jerk: 'Jerkiness',
  engagement_firing_rate: 'Time firing',
}
const FEATURES = Object.keys(LABELS)
const INNER = 30
const LENGTH = 62

// One petal per measurement. Its length is the share of the demo players with a
// lower value (lib/aimShares.js). The petals move when the player changes, and
// stay short while values is null (loading).
export default function AimPrint({ playerId, clusterId, values }) {
  const shares = getAimShares(values)
  return (
    <svg viewBox="-100 -100 200 200" role="img" aria-label={`Aim print of player ${playerId}`} className="h-full w-full">
      <circle r={INNER + LENGTH} fill="none" className="stroke-line" />
      <circle r={INNER + LENGTH / 2} fill="none" className="stroke-line" strokeDasharray="2 5" />
      <g className={`transition-colors duration-500 ${getClusterStyle(clusterId).fill}`}>
        {FEATURES.map((name, i) => (
          <g key={name} transform={`rotate(${(i * 360) / FEATURES.length})`}>
            <path
              d={`M-6 ${-INNER}L-13 ${-INNER - LENGTH}H13L6 ${-INNER}Z`}
              className="petal"
              style={{ '--reach': Math.max(shares[name], 3) / 100, transitionDelay: `${i * 25}ms` }}
            >
              <title>{`${LABELS[name]}: higher than ${shares[name]}% of the demo players`}</title>
            </path>
          </g>
        ))}
      </g>
      <text textAnchor="middle" dominantBaseline="central" className="fill-content text-[19px] font-bold">
        {playerId.length > 6 ? '' : playerId}
      </text>
    </svg>
  )
}
