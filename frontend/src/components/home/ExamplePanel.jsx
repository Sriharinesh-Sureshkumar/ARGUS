import { useState } from 'react'

import example from '../../lib/exampleResults.json'
import ArchetypeChip from '../ArchetypeChip.jsx'
import ShapCard from '../player/ShapCard.jsx'

// A small working copy of the results screen. The data is ARGUS's own saved
// output for sample_data/demo_players.csv, so it shows without the server.
export default function ExamplePanel() {
  const [selectedId, setSelectedId] = useState(example.players[0].player_id)
  const player = example.players.find((p) => p.player_id === selectedId)

  return (
    <section
      aria-label="Example results"
      className="grid overflow-hidden rounded-lg border border-line bg-surface grid-cols-[minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)]"
    >
      <div className="border-b border-line p-3 md:border-r md:border-b-0">
        <h2 className="px-2 pt-1 pb-2 text-sm text-content-muted">Watch first</h2>
        <ol className="grid grid-cols-2 gap-1 md:grid-cols-1">
          {example.players.map((p) => (
            <li key={p.player_id}>
              <button
                type="button"
                aria-pressed={p.player_id === selectedId}
                onClick={() => setSelectedId(p.player_id)}
                className={`flex w-full items-center gap-3 rounded-md px-2 py-2 text-left font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button ${
                  p.player_id === selectedId ? 'bg-bar-track text-content' : 'text-content-muted hover:bg-row-highlight hover:text-content'
                }`}
              >
                <span className="w-4 text-content-muted">{p.rank}</span>
                <span className="flex-1">{p.player_id}</span>
                <span>{p.ensemble_score.toFixed(2)}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="bg-table-header p-5 md:min-h-[26rem] md:p-6">
        <p className="text-sm text-content-muted">
          Example: {example.filename}, {example.player_count} players
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2" aria-live="polite">
          <h3 className="text-2xl font-semibold text-content">Player {player.player_id}</h3>
          <ArchetypeChip clusterId={player.cluster_id} archetypeName={player.archetype_name} />
        </div>
        <p className="mt-1 text-content-muted">
          Rank {player.rank} of {example.player_count}. Suspicion score {player.ensemble_score.toFixed(2)}.
        </p>
        <h4 className="mt-5 font-semibold text-content">Why this player ranks high</h4>
        <div key={player.player_id} className="reasons mt-1">
          <ShapCard status="ready" shapValues={player.shap_values} />
        </div>
      </div>
    </section>
  )
}
