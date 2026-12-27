import { useEffect, useState } from 'react'

import example from '../../lib/exampleResults.json'
import { OPERATORS } from '../../lib/operators.js'
import ArchetypeChip from '../ArchetypeChip.jsx'
import AimPrint from '../player/AimPrint.jsx'
import PlayerStats from '../player/PlayerStats.jsx'
import ShapCard from '../player/ShapCard.jsx'

const SECONDS_PER_PLAYER = 5

// Draws every player in the same place and shows one, so the panel is always
// as tall as its tallest player and does not jump when the player changes.
function Stack({ index, activeClass = '', children, ...props }) {
  return (
    <div className="grid" {...props}>
      {example.players.map((p, i) => (
        <div key={p.player_id} className={`min-w-0 [grid-area:1/1] ${i === index ? `shown ${activeClass}` : 'invisible'}`}>
          {children(p)}
        </div>
      ))}
    </div>
  )
}

// A small working copy of the results screen. The data is ARGUS's own saved
// output for sample_data/demo_players.csv, so it shows without the server.
// It steps through the players until someone picks one or presses Pause.
export default function ExamplePanel() {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const player = example.players[index]
  const operator = OPERATORS[player.rank]

  useEffect(() => {
    if (!playing) return undefined
    const timer = setInterval(() => setIndex((i) => (i + 1) % example.players.length), SECONDS_PER_PLAYER * 1000)
    return () => clearInterval(timer)
  }, [playing])

  function pick(i) {
    setPlaying(false)
    setIndex(i)
  }

  return (
    <section
      aria-label="Example results"
      className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-[12rem_minmax(0,1fr)]"
    >
      <div className="border-b border-line p-3 md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-2 pb-2">
          <h2 className="text-sm text-content-muted">Watch first</h2>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="rounded-sm px-1.5 py-0.5 text-sm text-content hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
          >
            {playing ? 'Pause' : 'Play'}
          </button>
        </div>
        <ol className="grid grid-cols-2 gap-1 md:grid-cols-1">
          {example.players.map((p, i) => (
            <li key={p.player_id}>
              <button
                type="button"
                aria-pressed={i === index}
                onClick={() => pick(i)}
                className={`relative flex w-full items-center gap-3 overflow-hidden rounded-md px-2 py-2 text-left font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button ${
                  i === index ? 'bg-bar-track text-content' : 'text-content-muted hover:bg-row-highlight hover:text-content'
                }`}
              >
                <span className="w-4 text-content-muted">{p.rank}</span>
                <span className="flex-1">{p.player_id}</span>
                <span>{p.ensemble_score.toFixed(2)}</span>
                {playing && i === index && (
                  <span
                    aria-hidden="true"
                    className="turn-timer absolute inset-x-0 bottom-0 h-0.5 bg-bar-fill"
                    style={{ animationDuration: `${SECONDS_PER_PLAYER}s` }}
                  />
                )}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="bg-table-header p-5">
        <Stack index={index} aria-live={playing ? 'off' : 'polite'}>
          {(p) => (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h3 className="text-2xl font-semibold text-content">Player {p.player_id}</h3>
                <ArchetypeChip clusterId={p.cluster_id} archetypeName={p.archetype_name} />
              </div>
              <p className="mt-1 text-content-muted">
                Rank {p.rank} of {example.player_count}. Suspicion score {p.ensemble_score.toFixed(2)}.
              </p>
            </>
          )}
        </Stack>

        <div className={`mt-4 flex flex-wrap items-center justify-center gap-4 ${operator ? '' : 'sm:flex-nowrap'}`}>
          {operator && (
            <figure key={operator.src} className="stat-in w-28 shrink-0 text-center sm:w-44">
              <img src={operator.src} alt="" className="h-48 w-full object-contain object-bottom" />
              <figcaption className="text-sm text-content-muted">{operator.name} (artwork)</figcaption>
            </figure>
          )}
          <div className="h-48 w-48 shrink-0">
            <AimPrint playerId={player.player_id} clusterId={player.cluster_id} higherThan={player.higher_than} />
          </div>
          <PlayerStats values={player.values} className={`w-full min-w-0 grid-cols-2 ${operator ? 'sm:grid-cols-4' : ''}`} />
        </div>
        <p className="mt-2 text-sm text-content-muted">
          Each petal is one aim measurement. Longer means higher than more of the other players.
        </p>

        <h4 className="mt-4 font-semibold text-content">Why this player ranks high</h4>
        <Stack index={index} activeClass="reasons">
          {(p) => <ShapCard status="ready" shapValues={p.shap_values} />}
        </Stack>
        <p className="mt-2 text-sm text-content-muted">
          Real ARGUS output for {example.filename}. The file has no player names.
        </p>
      </div>
    </section>
  )
}
