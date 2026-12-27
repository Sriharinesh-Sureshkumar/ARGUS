import ArchetypeChip from '../ArchetypeChip.jsx'
import InfoDisclosure from '../InfoDisclosure.jsx'
import AimPrint from './AimPrint.jsx'
import PlayerStats from './PlayerStats.jsx'
import ShapCard from './ShapCard.jsx'

const SHAP_INFO_TEXT =
  "Each bar shows how much a feature pushed this player's score up (positive) or down (negative), using SHAP. Longer bar = bigger influence."

export const PETAL_TEXT = 'Each petal is one aim measurement. Longer means higher than more of the 124 demo players.'

// One player: who, where in the list, how they aim and why they rank there.
// player comes from the analysis; detail is useLoad() of GET /player.
export default function PlayerCard({ player, total, detail, heading: Heading = 'h2', action }) {
  const values = detail.data
    ? Object.fromEntries(detail.data.shap_values.map((s) => [s.feature_name, s.feature_value]))
    : null
  const Subheading = Heading === 'h1' ? 'h2' : 'h3'

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0" aria-live="polite">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Heading className="text-2xl font-semibold wrap-anywhere text-content">Player {player.player_id}</Heading>
            <ArchetypeChip clusterId={player.cluster_id} archetypeName={player.archetype_name} />
          </div>
          <p className="mt-1 text-content-muted">
            Rank {player.rank} of {total}. Suspicion score {player.ensemble_score.toFixed(2)}.
          </p>
        </div>
        {action}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-5 sm:flex-nowrap">
        <div className="h-48 w-48 shrink-0 lg:h-56 lg:w-56">
          <AimPrint playerId={player.player_id} clusterId={player.cluster_id} values={values} />
        </div>
        <PlayerStats values={values} className="w-full min-w-0 grid-cols-2" />
      </div>
      <p className="mt-2 text-sm text-content-muted">{PETAL_TEXT}</p>

      <div className="mt-4 flex items-center gap-2">
        <Subheading className="font-semibold text-content">Why this player ranks here</Subheading>
        <InfoDisclosure text={SHAP_INFO_TEXT} />
      </div>
      <div key={player.player_id} className="reasons min-h-80 sm:min-h-64">
        <ShapCard
          status={detail.status}
          shapValues={detail.data?.shap_values}
          error={detail.error}
          onRetry={detail.retry}
        />
      </div>
    </>
  )
}
