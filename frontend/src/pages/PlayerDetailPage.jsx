import { Link, useParams } from 'react-router-dom'

import { getAnalysis } from '../api/history.js'
import { getPlayer } from '../api/player.js'
import ArchetypeDescription from '../components/ArchetypeDescription.jsx'
import ClusterScatter from '../components/ClusterScatter.jsx'
import Collapsible from '../components/Collapsible.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import { BackArrowIcon } from '../components/icons.jsx'
import InfoDisclosure from '../components/InfoDisclosure.jsx'
import PanelSkeleton from '../components/PanelSkeleton.jsx'
import PlayerCard from '../components/player/PlayerCard.jsx'
import RawFeatureTable from '../components/player/RawFeatureTable.jsx'
import SimilarPlayers from '../components/player/SimilarPlayers.jsx'
import SplitPanel from '../components/SplitPanel.jsx'
import StatTiles from '../components/StatTiles.jsx'
import { PRIMARY_BUTTON } from '../lib/buttons.js'
import { useLoad } from '../lib/useLoad.js'
import { useMapReference } from '../lib/useMapReference.js'
import { usePageTitle } from '../lib/usePageTitle.js'

const NOT_FOUND_CODES = new Set(['player_not_found', 'analysis_not_found'])

const SCATTER_INFO_TEXT =
  'Each dot is a player, positioned by a 2D map (UMAP) of how the autoencoder summarises their features. Players with similar behaviour sit closer together. The position does not affect the suspicion score.'

export default function PlayerDetailPage() {
  const { analysisId, playerId } = useParams()
  usePageTitle(playerId)
  const referencePoints = useMapReference()
  const analysis = useLoad(analysisId, (signal) => getAnalysis(analysisId, { signal }))
  const detail = useLoad(`${analysisId}:${playerId}`, (signal) => getPlayer(analysisId, playerId, { signal }))

  // A 404 from either request means there is nothing to show at all. Any other
  // player error stays inside the card, because the rest needs only the analysis.
  const pageError = analysis.error ?? (NOT_FOUND_CODES.has(detail.error?.code) ? detail.error : null)
  if (pageError) {
    const isNotFound = NOT_FOUND_CODES.has(pageError.code)
    const backToUpload = pageError.code === 'analysis_not_found'
    return (
      <>
        <h1 className="sr-only">Player {playerId}</h1>
        <ErrorPanel
          error={pageError}
          onRetry={isNotFound ? undefined : analysis.retry}
          actions={
            isNotFound && (
              <Link to={backToUpload ? '/upload' : `/results/${analysisId}`} className={PRIMARY_BUTTON}>
                {backToUpload ? 'Back to upload' : 'Back to results'}
              </Link>
            )
          }
        />
      </>
    )
  }

  const players = analysis.data?.players
  const player = players?.find((p) => p.player_id === playerId)
  if (!player) return <PanelSkeleton />

  const clusterLabels = Object.fromEntries(
    players.filter((p) => p.cluster_id != null).map((p) => [p.cluster_id, p.archetype_name]),
  )

  return (
    <>
      <Link
        to={`/results/${analysisId}?player=${encodeURIComponent(playerId)}`}
        className="mb-4 inline-flex items-center gap-2 rounded-sm text-content-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
      >
        <BackArrowIcon className="h-4 w-4" />
        Back to the ranked list
      </Link>

      <SplitPanel label={`Player ${playerId}`} list={<SimilarPlayers analysisId={analysisId} playerId={playerId} />}>
        <PlayerCard player={player} total={analysis.data.player_count} detail={detail} heading="h1" />
      </SplitPanel>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section className="rounded-lg border border-line bg-surface p-5">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-content">Where this player sits</h2>
            <InfoDisclosure text={SCATTER_INFO_TEXT} />
          </div>
          <div className="mt-4">
            <ClusterScatter
              points={players.map((p) => ({ id: p.player_id, x: p.umap_x, y: p.umap_y, clusterId: p.cluster_id }))}
              highlightId={playerId}
              clusterLabels={clusterLabels}
              referencePoints={referencePoints}
            />
          </div>
        </section>

        <section className="space-y-5 rounded-lg border border-line bg-surface p-5">
          <div>
            <h2 className="font-semibold text-content">How the score was made</h2>
            <StatTiles
              className="mt-3 grid-cols-2"
              stats={[
                { label: 'Isolation Forest', value: player.if_score.toFixed(2) },
                { label: 'Autoencoder', value: player.ae_score.toFixed(2) },
              ]}
            />
            <p className="mt-2 text-sm text-content-muted">
              The suspicion score, {player.ensemble_score.toFixed(2)}, blends these two model scores.
            </p>
          </div>
          {detail.data?.archetype_description && (
            <div className="border-t border-line pt-4">
              <h2 className="mb-2 font-semibold text-content">Play style: {player.archetype_name}</h2>
              <ArchetypeDescription text={detail.data.archetype_description} />
            </div>
          )}
          {detail.data && (
            <div className="border-t border-line pt-4">
              <Collapsible summary="Raw feature values" hintPrefix="11">
                <RawFeatureTable shapValues={detail.data.shap_values} />
              </Collapsible>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
