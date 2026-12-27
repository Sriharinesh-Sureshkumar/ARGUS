import { Link } from 'react-router-dom'

import { getAnalysis } from '../../api/history.js'
import { PRIMARY_BUTTON } from '../../lib/buttons.js'
import { getClusterStyle } from '../../lib/clusters.js'
import { formatAnalysisDateTime } from '../../lib/dates.js'
import { useLoad } from '../../lib/useLoad.js'
import ErrorPanel from '../ErrorPanel.jsx'
import { TrashIcon } from '../icons.jsx'
import { ListRow } from '../SplitPanel.jsx'
import StatTiles from '../StatTiles.jsx'

const TOP = 5

function countStyles(players) {
  const styles = new Map()
  for (const p of players) {
    const style = styles.get(p.cluster_id) ?? { id: p.cluster_id, name: p.archetype_name ?? 'Unassigned', count: 0 }
    style.count += 1
    styles.set(p.cluster_id, style)
  }
  return [...styles.values()].sort((a, b) => b.count - a.count)
}

// One past upload: its numbers, play styles and the first players to watch.
export default function AnalysisCard({ item, onDelete }) {
  const id = item.analysis_id
  const { status, data, error, retry } = useLoad(id, (signal) => getAnalysis(id, { signal }))
  const filename = item.csv_filename || `Analysis #${id}`
  const players = data?.players ?? []
  const styles = countStyles(players)
  const middle = players.length ? players[Math.floor(players.length / 2)] : null

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0" aria-live="polite">
          <h2 className="text-2xl font-semibold wrap-anywhere text-content">{filename}</h2>
          <p className="mt-1 text-content-muted">Analysed {formatAnalysisDateTime(item.created_at)}</p>
        </div>
        <div className="flex gap-3">
          <Link to={`/results/${id}`} className={PRIMARY_BUTTON}>Open results</Link>
          <button
            type="button"
            onClick={onDelete}
            className="flex items-center gap-2 rounded-md border border-line px-4 py-2 font-medium text-accent-red transition-colors hover:bg-accent-red/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
          >
            <TrashIcon className="h-5 w-5" />
            Delete
          </button>
        </div>
      </div>

      {status === 'error' ? (
        <div className="mt-5">
          <ErrorPanel error={error} onRetry={retry} />
        </div>
      ) : (
        <>
          <StatTiles
            className="mt-5 grid-cols-1 sm:grid-cols-3"
            stats={[
              { label: 'Players', value: String(item.player_count), note: 'in the file' },
              { label: 'Highest score', value: data ? (players[0]?.ensemble_score.toFixed(2) ?? '-') : null, note: 'suspicion score' },
              { label: 'Middle score', value: data ? (middle?.ensemble_score.toFixed(2) ?? '-') : null, note: 'the player halfway down the list' },
            ]}
          />

          <h3 className="mt-6 font-semibold text-content">Play styles</h3>
          <div key={`bar-${id}-${status}`} className="grow-bar mt-3 flex h-3 gap-0.5 overflow-hidden rounded-full bg-bar-track">
            {styles.map((s) => (
              <span key={s.id} className={getClusterStyle(s.id).dot} style={{ flexGrow: s.count }} />
            ))}
          </div>
          <ul className="mt-3 flex min-h-6 flex-wrap gap-x-6 gap-y-1">
            {styles.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-content-muted">
                <span className={`h-2.5 w-2.5 rounded-full ${getClusterStyle(s.id).dot}`} />
                {s.name} <span className="font-mono text-content">{s.count}</span>
              </li>
            ))}
          </ul>

          <h3 className="mt-6 font-semibold text-content">Watch first</h3>
          <ol key={`top-${id}-${status}`} className="rise-list mt-2 min-h-80 max-w-2xl space-y-1">
            {status === 'loading'
              ? Array.from({ length: TOP }, (_, i) => <li key={i} className="skeleton-shimmer h-14 rounded-md" />)
              : players.slice(0, TOP).map((p) => (
                  <li key={p.player_id}>
                    <ListRow
                      to={`/results/${id}?player=${encodeURIComponent(p.player_id)}`}
                      lead={p.rank}
                      title={p.player_id}
                      note={p.archetype_name}
                      value={p.ensemble_score.toFixed(2)}
                    />
                  </li>
                ))}
          </ol>
        </>
      )}
    </>
  )
}
