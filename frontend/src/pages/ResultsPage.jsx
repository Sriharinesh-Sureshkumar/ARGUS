import { useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { getAnalysis, listHistory } from '../api/history.js'
import { getPlayer } from '../api/player.js'
import ErrorPanel from '../components/ErrorPanel.jsx'
import { SearchIcon } from '../components/icons.jsx'
import PageHeader from '../components/PageHeader.jsx'
import PanelSkeleton from '../components/PanelSkeleton.jsx'
import PlayerCard from '../components/player/PlayerCard.jsx'
import Pagination from '../components/results/Pagination.jsx'
import SplitPanel, { LIST_BUTTON, ListHeader, ListRow } from '../components/SplitPanel.jsx'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/buttons.js'
import { formatAnalysisDate } from '../lib/dates.js'
import { downloadResults } from '../lib/downloadCsv.js'
import { useSettings } from '../lib/settings.js'
import { showDetail } from '../lib/showDetail.js'
import { showToast } from '../lib/toast.js'
import { useLoad } from '../lib/useLoad.js'
import { usePageTitle } from '../lib/usePageTitle.js'

function RankedList({ players, selectedId, onSelect }) {
  const { rows: pageSize } = useSettings()
  const [query, setQuery] = useState('')
  const [lowestFirst, setLowestFirst] = useState(false)
  // Open on the page that holds the chosen player (coming back from their page).
  const [page, setPage] = useState(() => {
    const index = players.findIndex((p) => p.player_id === selectedId)
    return index === -1 ? 1 : Math.floor(index / pageSize) + 1
  })

  const text = query.trim().toLowerCase()
  const matching = text ? players.filter((p) => p.player_id.toLowerCase().includes(text)) : players
  const ordered = lowestFirst ? matching.toReversed() : matching
  const totalPages = Math.max(1, Math.ceil(ordered.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const start = (currentPage - 1) * pageSize
  const visible = ordered.slice(start, start + pageSize)

  return (
    <>
      <ListHeader title="Watch first">
        <button
          type="button"
          onClick={() => {
            setLowestFirst((v) => !v)
            setPage(1)
          }}
          className={LIST_BUTTON}
        >
          {lowestFirst ? 'Show highest first' : 'Show lowest first'}
        </button>
      </ListHeader>
      <label className="mb-2 flex items-center gap-2 rounded-md border border-line bg-table-header px-3 focus-within:ring-2 focus-within:ring-primary-button">
        <SearchIcon className="h-4 w-4 shrink-0 text-content-muted" />
        <span className="sr-only">Search player ID</span>
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(1)
          }}
          placeholder="Search player ID"
          className="w-full bg-transparent py-2 text-content placeholder:text-content-muted focus:outline-none"
        />
      </label>
      <p className="sr-only" aria-live="polite">
        {text && `${matching.length} players match`}
      </p>
      {visible.length === 0 ? (
        <p className="px-2 py-6 text-content-muted">No player ID contains &quot;{query.trim()}&quot;.</p>
      ) : (
        <ol key={`${currentPage}-${lowestFirst}`} className="rise-list space-y-1">
          {visible.map((p) => (
            <li key={p.player_id}>
              <ListRow
                lead={p.rank}
                title={p.player_id}
                note={p.archetype_name}
                value={p.ensemble_score.toFixed(2)}
                selected={p.player_id === selectedId}
                onClick={() => onSelect(p.player_id)}
              />
            </li>
          ))}
        </ol>
      )}
      {visible.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-2">
          <p className="text-sm text-content-muted">
            {start + 1}-{start + visible.length} of {ordered.length}
          </p>
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}
    </>
  )
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    showToast('Link copied. It works until the server restarts.')
  } catch {
    showToast('The browser blocked copying. Copy the address bar instead.')
  }
}

function Results({ analysis, meta }) {
  const analysisId = analysis.analysis_id
  const [searchParams, setSearchParams] = useSearchParams()
  const detailRef = useRef(null)
  const wanted = searchParams.get('player')
  const player = analysis.players.find((p) => p.player_id === wanted) ?? analysis.players[0]
  const detail = useLoad(player ? player.player_id : null, (signal) => getPlayer(analysisId, player.player_id, { signal }))

  function select(playerId) {
    setSearchParams({ player: playerId }, { replace: true, state: { keepPlace: true } })
    showDetail(detailRef)
  }

  return (
    <>
      <PageHeader
        title={meta?.csv_filename || `Analysis #${analysisId}`}
        actions={
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={SECONDARY_BUTTON}
              onClick={() => {
                downloadResults(analysis.players, meta?.csv_filename || `analysis_${analysisId}`)
                showToast('Ranked list downloaded.')
              }}
            >
              Download list
            </button>
            <button type="button" className={SECONDARY_BUTTON} onClick={copyLink}>Copy link</button>
            <Link to={`/clusters?analysis=${analysisId}`} className={SECONDARY_BUTTON}>See play styles</Link>
          </div>
        }
      >
        {analysis.player_count} players{meta ? `, analysed ${formatAnalysisDate(meta.created_at)}` : ''}. This is a list for a
        person to review, not a final decision.
      </PageHeader>
      {player ? (
        <SplitPanel
          label="Ranked players"
          detailRef={detailRef}
          list={<RankedList players={analysis.players} selectedId={player.player_id} onSelect={select} />}
        >
          <PlayerCard
            player={player}
            total={analysis.player_count}
            detail={detail}
            action={
              <Link to={`/results/${analysisId}/player/${encodeURIComponent(player.player_id)}`} className={SECONDARY_BUTTON}>
                Open player page
              </Link>
            }
          />
        </SplitPanel>
      ) : (
        <p className="text-content-muted">This analysis has no players.</p>
      )}
    </>
  )
}

export default function ResultsPage() {
  const { analysisId } = useParams()
  const result = useLoad(analysisId, async (signal) => {
    const [analysis, history] = await Promise.all([
      getAnalysis(analysisId, { signal }),
      // Without the history list the title falls back to "Analysis #<id>".
      listHistory({ signal }).catch(() => []),
    ])
    return { analysis, meta: history.find((h) => h.analysis_id === analysis.analysis_id) ?? null }
  })
  usePageTitle(`Results - ${result.data?.meta?.csv_filename || `Analysis #${analysisId}`}`)

  if (result.status === 'loading') return <PanelSkeleton />
  if (result.status === 'error') {
    const isNotFound = result.error.code === 'analysis_not_found'
    return (
      <>
        <h1 className="sr-only">Results</h1>
        <ErrorPanel
          error={result.error}
          onRetry={isNotFound ? undefined : result.retry}
          actions={
            isNotFound && (
              <>
                <Link to="/upload" className={PRIMARY_BUTTON}>Back to upload</Link>
                <Link to="/history" className={SECONDARY_BUTTON}>Open history</Link>
              </>
            )
          }
        />
      </>
    )
  }
  return <Results key={analysisId} {...result.data} />
}
