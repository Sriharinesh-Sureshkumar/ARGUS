import { useEffect, useState } from 'react'

import example from '../../lib/exampleResults.json'
import { OPERATORS } from '../../lib/operators.js'
import ArchetypeChip from '../ArchetypeChip.jsx'
import { isMotionOff } from '../../lib/settings.js'
import AimPrint from '../player/AimPrint.jsx'
import { PETAL_TEXT } from '../player/PlayerCard.jsx'
import PlayerStats from '../player/PlayerStats.jsx'
import ShapCard from '../player/ShapCard.jsx'
import SplitPanel, { LIST_BUTTON, ListHeader, ListRow } from '../SplitPanel.jsx'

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
  const [playing, setPlaying] = useState(() => !isMotionOff())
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
    <SplitPanel
      label="Example results"
      narrow
      list={
        <>
          <ListHeader title="Watch first">
            <button type="button" onClick={() => setPlaying((p) => !p)} className={LIST_BUTTON}>
              {playing ? 'Pause' : 'Play'}
            </button>
          </ListHeader>
          <ol className="grid grid-cols-2 gap-1 md:grid-cols-1">
            {example.players.map((p, i) => (
              <li key={p.player_id}>
                <ListRow
                  lead={p.rank}
                  title={p.player_id}
                  value={p.ensemble_score.toFixed(2)}
                  selected={i === index}
                  onClick={() => pick(i)}
                >
                  {playing && i === index && (
                    <span
                      aria-hidden="true"
                      className="turn-timer absolute inset-x-0 bottom-0 h-0.5 bg-bar-fill"
                      style={{ animationDuration: `${SECONDS_PER_PLAYER}s` }}
                    />
                  )}
                </ListRow>
              </li>
            ))}
          </ol>
        </>
      }
    >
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
          <AimPrint playerId={player.player_id} clusterId={player.cluster_id} values={player.values} />
        </div>
        <PlayerStats values={player.values} className={`w-full min-w-0 grid-cols-2 ${operator ? 'sm:grid-cols-4' : ''}`} />
      </div>
      <p className="mt-2 text-sm text-content-muted">
        {PETAL_TEXT}
      </p>

      <h4 className="mt-4 font-semibold text-content">Why this player ranks here</h4>
      <Stack index={index} activeClass="reasons">
        {(p) => <ShapCard status="ready" shapValues={p.shap_values} />}
      </Stack>
      <p className="mt-2 text-sm text-content-muted">
        Real ARGUS output for {example.filename}. The file has no player names.
      </p>
    </SplitPanel>
  )
}
