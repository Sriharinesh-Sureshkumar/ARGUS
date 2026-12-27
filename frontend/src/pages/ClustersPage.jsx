import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { normalizeError } from '../api/client.js'
import { getClusters } from '../api/clusters.js'
import { listHistory } from '../api/history.js'
import ArchetypeDescription from '../components/ArchetypeDescription.jsx'
import ClusterScatter, { MAX_BACKGROUND_POINTS } from '../components/ClusterScatter.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import PageHeader from '../components/PageHeader.jsx'
import PanelSkeleton from '../components/PanelSkeleton.jsx'
import SplitPanel, { ListHeader, ListRow } from '../components/SplitPanel.jsx'
import StatTiles from '../components/StatTiles.jsx'
import { SECONDARY_BUTTON } from '../lib/buttons.js'
import { getClusterStyle } from '../lib/clusters.js'
import { formatAnalysisDate } from '../lib/dates.js'
import { getShortArchetypeSummary } from '../lib/shap.js'
import { showDetail } from '../lib/showDetail.js'
import { useMapReference } from '../lib/useMapReference.js'
import { usePageTitle } from '../lib/usePageTitle.js'

// k=3, fixed by training (src/lib/clusters.js) -- always rendered as
// 3 rows even if this analysis has zero players in one of them (the
// backend's `archetypes` array simply omits a cluster with no members
// here, see docs/PROJECT_LOG.md Phase 4.2.4b).
const CANONICAL_CLUSTER_IDS = [0, 1, 2]

// Above this, "Average suspicion scores are similar across styles"
// would be overclaiming.
const SCORE_SPREAD_THRESHOLD = 0.15

export default function ClustersPage() {
  usePageTitle('Clusters')

  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const referencePoints = useMapReference()
  const analysisIdParam = searchParams.get('analysis')

  const [retryKey, setRetryKey] = useState(0)
  const [result, setResult] = useState({ key: null, data: null, meta: null, error: null })
  // The chosen style is in the address (?style=1), so the menu can link to it.
  const focusedClusterId = CANONICAL_CLUSTER_IDS.find((cid) => String(cid) === searchParams.get('style')) ?? null
  const detailRef = useRef(null)

  const requestKey = `${analysisIdParam ?? 'latest'}:${retryKey}`

  useEffect(() => {
    let ignore = false
    const controller = new AbortController()
    const analysisId = analysisIdParam ? Number(analysisIdParam) : undefined

    Promise.all([
      getClusters({ analysisId, signal: controller.signal }),
      // A broken/empty history list must not block the page -- the
      // header just falls back to "Analysis #<id>" with no filename/date.
      listHistory({ signal: controller.signal }).catch(() => null),
    ])
      .then(([clusters, historyList]) => {
        if (ignore) return
        const matched = Array.isArray(historyList)
          ? (historyList.find((h) => h.analysis_id === clusters.analysis_id) ?? null)
          : null
        setResult({ key: requestKey, data: clusters, meta: matched, error: null })
      })
      .catch(async (err) => {
        if (ignore) return
        const normalized = await normalizeError(err)
        if (normalized === null) return
        setResult({ key: requestKey, data: null, meta: null, error: normalized })
      })

    return () => {
      ignore = true
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- requestKey is derived from analysisIdParam + retryKey
  }, [requestKey])

  const isLoading = result.key !== requestKey

  if (isLoading) {
    return <PanelSkeleton />
  }

  if (result.error) {
    const code = result.error.code
    const isNoAnalyses = code === 'no_analyses'
    const isNotFound = code === 'analysis_not_found'
    return (
      <>
        <h1 className="sr-only">Clusters</h1>
        <ErrorPanel
          error={result.error}
          onRetry={isNoAnalyses || isNotFound ? undefined : () => setRetryKey((k) => k + 1)}
          actions={
            isNoAnalyses ? (
              <Link
                to="/upload"
                className="rounded-md bg-primary-button px-4 py-2 font-medium text-button-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
              >
                Back to upload
              </Link>
            ) : isNotFound ? (
              <Link
                to="/history"
                className="rounded-md bg-primary-button px-4 py-2 font-medium text-button-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
              >
                Open history
              </Link>
            ) : undefined
          }
        />
      </>
    )
  }

  const { data, meta } = result
  const analysisId = data.analysis_id
  const total = data.players.length

  const subtitleParts = [`Analysis #${analysisId}`]
  if (meta) {
    if (meta.csv_filename) subtitleParts.push(meta.csv_filename)
    subtitleParts.push(formatAnalysisDate(meta.created_at))
  }

  const byClusterId = new Map(data.archetypes.map((a) => [a.cluster_id, a]))
  const cards = CANONICAL_CLUSTER_IDS.map((cid) => {
    const a = byClusterId.get(cid)
    if (a) {
      return { ...a, hasPlayers: true, share: total > 0 ? (a.player_count / total) * 100 : 0 }
    }
    // Zero players in this cluster for this analysis -- the backend
    // omits it from `archetypes` entirely rather than sending a
    // player_count of 0, so the name/description it would have used
    // aren't available here. "Cluster <id>" mirrors the backend's own
    // fallback (api/routes/clusters.py) rather than inventing a label.
    return {
      cluster_id: cid,
      archetype_name: `Cluster ${cid}`,
      archetype_description: null,
      player_count: 0,
      avg_ensemble_score: null,
      cheater_pct_in_training: null,
      hasPlayers: false,
      share: 0,
    }
  })

  const presentScores = data.archetypes.map((a) => a.avg_ensemble_score)
  const scoreSpread = presentScores.length > 0 ? Math.max(...presentScores) - Math.min(...presentScores) : 0
  const scoresAreSimilar = scoreSpread <= SCORE_SPREAD_THRESHOLD

  const clusterLabels = {}
  for (const a of data.archetypes) clusterLabels[a.cluster_id] = a.archetype_name

  const scatterPoints = data.players.map((p) => ({
    id: p.player_id,
    x: p.umap_x,
    y: p.umap_y,
    clusterId: p.cluster_id,
    score: p.ensemble_score,
  }))

  const focused = cards.find((card) => card.cluster_id === focusedClusterId) ?? null
  const summary = focused?.hasPlayers ? getShortArchetypeSummary(focused.archetype_description) : ''

  function focus(cid) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (cid === null || cid === focusedClusterId) next.delete('style')
        else next.set('style', cid)
        return next
      },
      { replace: true, state: { keepPlace: true } },
    )
    showDetail(detailRef)
  }

  function handlePointClick(point) {
    navigate(`/results/${analysisId}/player/${encodeURIComponent(point.id)}`)
  }

  return (
    <>
      <PageHeader
        title="Play styles"
        actions={
          <Link to={`/results/${analysisId}`} className={SECONDARY_BUTTON}>
            View ranked list
          </Link>
        }
      >
        {subtitleParts.join(', ')}
      </PageHeader>

      <SplitPanel
        label="Play styles"
        detailRef={detailRef}
        list={
          <>
            <ListHeader title="Pick a style" />
            <ul className="rise-list space-y-1">
              <li>
                <ListRow
                  lead={<span className="block h-3 w-3 rounded-full border-2 border-content-muted" />}
                  title="All players"
                  value={total}
                  selected={focused === null}
                  onClick={() => focus(null)}
                />
              </li>
              {cards.map((card) => (
                <li key={card.cluster_id}>
                  <ListRow
                    lead={<span className={`block h-3 w-3 rounded-full ${getClusterStyle(card.cluster_id).dot}`} />}
                    title={card.archetype_name}
                    note={`${card.share.toFixed(1)}% of players`}
                    value={card.player_count}
                    selected={focusedClusterId === card.cluster_id}
                    onClick={() => focus(card.cluster_id)}
                  />
                </li>
              ))}
            </ul>
            <p className="mt-4 px-2 text-sm text-content-muted">
              The three styles divide one continuous range of playing. They are not separate types of player, and they say
              nothing about guilt.
              {scoresAreSimilar && ' Average suspicion scores are similar across styles.'}
            </p>
          </>
        }
      >
        <div aria-live="polite">
          <h2 className="text-2xl font-semibold text-content">{focused ? focused.archetype_name : 'All players'}</h2>
          <p className="mt-1 text-content-muted">
            {focused ? summary || 'No players of this style in this upload.' : 'Each dot is a player. Click one to open their page.'}
          </p>
        </div>

        {focused?.hasPlayers && (
          <StatTiles
            className="mt-4 grid-cols-2 lg:grid-cols-4"
            stats={[
              { label: 'Players', value: String(focused.player_count), note: 'in this upload' },
              { label: 'Share', value: `${focused.share.toFixed(1)}%`, note: 'of this upload' },
              { label: 'Average score', value: focused.avg_ensemble_score.toFixed(2), note: 'suspicion score' },
              {
                label: 'Labelled cheaters',
                value: `${focused.cheater_pct_in_training.toFixed(1)}%`,
                note: 'in training data, not your upload; labels are noisy',
              },
            ]}
          />
        )}

        <div className="mt-4">
          <ClusterScatter
            points={scatterPoints}
            clusterLabels={clusterLabels}
            focusedClusterId={focusedClusterId}
            onPointClick={handlePointClick}
            stacked
            height={400}
            referencePoints={referencePoints}
          />
        </div>
        {total > MAX_BACKGROUND_POINTS && (
          <p className="mt-2 text-xs text-content-muted">
            Showing {MAX_BACKGROUND_POINTS} of {total} players
          </p>
        )}

        {focused?.hasPlayers && (
          <div className="mt-5 max-w-xl border-t border-line pt-4">
            <h3 className="mb-2 font-semibold text-content">What defines this style in the training data</h3>
            <ArchetypeDescription text={focused.archetype_description} />
          </div>
        )}
      </SplitPanel>
    </>
  )
}
