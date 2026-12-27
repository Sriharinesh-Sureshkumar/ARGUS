import { useEffect, useRef, useState } from 'react'

import { getExampleMatch, uploadTicks } from '../api/aimCheck.js'
import { normalizeError } from '../api/client.js'
import RifleRack from '../components/aim/RifleRack.jsx'
import FightView from '../components/aim/FightView.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Scene from '../components/Scene.jsx'
import SplitPanel, { ListHeader, ListRow } from '../components/SplitPanel.jsx'
import StatTiles from '../components/StatTiles.jsx'
import DropZone from '../components/upload/DropZone.jsx'
import ProcessingSkeleton from '../components/upload/ProcessingSkeleton.jsx'
import { MAX_UPLOAD_BYTES } from '../config.js'
import { SECONDARY_BUTTON } from '../lib/buttons.js'
import exampleFight from '../lib/exampleFight.json'
import { showDetail } from '../lib/showDetail.js'
import { usePageTitle } from '../lib/usePageTitle.js'

const percent = (share) => `${Math.round(share * 100)}%`

function PlayerList({ result, selectedId, onSelect }) {
  return (
    <>
      <ListHeader title="Aim more unusual than">
        <span className="text-sm text-content-muted">of legit players</span>
      </ListHeader>
      <ul className="rise-list space-y-1">
        {result.players.map((p) => {
          const checked = p.more_unusual_than !== null
          return (
            <li key={p.player_id}>
              <ListRow
                title={p.player_id}
                note={
                  checked
                    ? `${percent(p.headshot_share)} headshots, ${p.fights_in_file} rifle fights`
                    : `Not enough fights to check (${p.fights_in_file})`
                }
                value={checked ? `${Math.floor(p.more_unusual_than)}%` : null}
                selected={p.player_id === selectedId}
                disabled={!checked}
                onClick={() => onSelect(p.player_id)}
              />
            </li>
          )
        })}
      </ul>
    </>
  )
}

function AimStats({ player, legitHeadshots }) {
  return (
    <StatTiles
      className="mt-4 grid-cols-1 sm:grid-cols-3"
      stats={[
        { label: 'Aim more unusual than', value: `${Math.floor(player.more_unusual_than)}%`, note: 'of legit players' },
        {
          label: 'Headshots',
          value: percent(player.headshot_share),
          note: legitHeadshots == null ? 'first hits to the head' : `half of legit players: ${percent(legitHeadshots)} or less`,
        },
        { label: 'Rifle fights', value: String(player.fights_in_file), note: 'in the file' },
      ]}
    />
  )
}

function PlayerFights({ player, result }) {
  const [index, setIndex] = useState(0)
  const fight = player.fights[index]
  return (
    <>
      <h2 className="text-2xl font-semibold text-content">
        Fights of <span className="font-mono">{player.player_id}</span>
      </h2>
      <AimStats player={player} legitHeadshots={result.legit_headshot_share} />
      <p className="mt-4 text-content-muted">
        The {result.fights_needed} fights that were checked, starting with the one that counted most. Use them to decide what to
        watch in the recording.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {player.fights.map((f, i) => (
          <button
            key={f.tick}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className={`rounded-md px-3 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button ${
              i === index ? 'bg-bar-track text-content' : 'bg-surface text-content-muted hover:bg-row-highlight hover:text-content'
            }`}
          >
            <span className="block">Tick {f.tick}</span>
            <span className="block text-xs">
              {Math.round(f.share)}% of score{f.headshot ? ', headshot' : ''}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-5">
        <FightView key={fight.tick} fight={fight} hitMoment={result.hit_moment} perSecond={result.moments_per_second} />
      </div>
    </>
  )
}

// What a result looks like, before anyone uploads: ARGUS's own output for the
// example match in public/, so it shows without the server.
function ExampleFight() {
  return (
    <section aria-label="Example fight" className="rounded-lg border border-line bg-table-header p-5">
      <h2 className="text-2xl font-semibold text-content">
        Example: <span className="font-mono">{exampleFight.player_id}</span>
      </h2>
      <AimStats player={exampleFight} />
      <div className="mt-5">
        <FightView
          fight={exampleFight.fight}
          hitMoment={exampleFight.hit_moment}
          perSecond={exampleFight.moments_per_second}
        />
      </div>
      <p className="mt-3 text-sm text-content-muted">Real ARGUS output for one fight in the example match.</p>
    </section>
  )
}

export default function AimCheckPage() {
  usePageTitle('Aim check')

  const [status, setStatus] = useState('idle') // "idle" | "processing" | "error" | "done"
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const controllerRef = useRef(null)
  const detailRef = useRef(null)

  useEffect(() => () => controllerRef.current?.abort(), [])

  function run(getFile) {
    const controller = new AbortController()
    controllerRef.current = controller
    setStatus('processing')
    getFile(controller.signal)
      .then((file) => uploadTicks(file, { signal: controller.signal }))
      .then((data) => {
        setResult(data)
        setSelectedId(data.players[0].more_unusual_than === null ? null : data.players[0].player_id)
        setStatus('done')
      })
      .catch(async (err) => {
        const normalized = await normalizeError(err)
        if (normalized === null) return
        setError(normalized)
        setStatus('error')
      })
  }

  function handleFile(file) {
    if (file.size > MAX_UPLOAD_BYTES) {
      setError({ message: `'${file.name}' is larger than the 10 MB limit.`, fix: 'Upload fewer matches at a time.' })
      setStatus('error')
      return
    }
    run(() => Promise.resolve(file))
  }

  const reset = () => setStatus('idle')
  const player = status === 'done' ? result.players.find((p) => p.player_id === selectedId) : null

  if (status === 'done') {
    return (
      <>
        <PageHeader
          title={result.filename}
          actions={<button type="button" className={SECONDARY_BUTTON} onClick={reset}>Check another file</button>}
        >
          A guide to what to review, not proof of cheating: legit players can look unusual, and careful cheaters can look
          normal.
        </PageHeader>
        <SplitPanel
          label="Players in this match"
          detailRef={detailRef}
          list={
            <PlayerList
              result={result}
              selectedId={selectedId}
              onSelect={(id) => {
                setSelectedId(id)
                showDetail(detailRef)
              }}
            />
          }
        >
          {player ? (
            <PlayerFights key={player.player_id} player={player} result={result} />
          ) : (
            <p className="text-content-muted">No player in this file has enough rifle fights to check.</p>
          )}
        </SplitPanel>
        <p className="mt-4 max-w-4xl text-sm text-content-muted">
          Each player is compared with {result.legit_players} legit CS2 players on {result.fights_needed} rifle fights. A value
          of 90% means about 1 in 10 legit players look at least as unusual; it is not the chance that someone cheats. Headshots
          counts first hits to the head in the same fights; half of the legit players are at or below{' '}
          {percent(result.legit_headshot_share)}.
        </p>
      </>
    )
  }

  return (
    <>
      <div className="grid items-center gap-10 xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] xl:gap-14">
        <Scene name="aim-check" />
        <section>
          <h1 className="text-5xl leading-[1.05] font-bold text-balance text-content sm:text-6xl">Aim check</h1>
          <p className="mt-5 max-w-lg text-xl text-content-muted">
            Compares how players aim in rifle fights with legit players, and shows which moments stood out.
          </p>
          <p className="mt-3 max-w-lg text-content-muted">
            It is a guide to what to review, not proof of cheating: legit players can look unusual, and careful cheaters can look
            normal.
          </p>
          <div className="mt-8" aria-live="polite">
            {status === 'idle' && (
              <>
                <DropZone
                  onFileSelected={handleFile}
                  accept=".npz"
                  buttonLabel="Choose a match file"
                  hints={['Or drop the file here. It needs to be .npz: convert a CS2 recording (.dem) on your computer first.', 'Max 10 MB, 100 players.']}
                >
                  <button
                    type="button"
                    className="mt-3 w-full rounded-md border border-line bg-surface px-6 py-3 text-lg font-semibold text-content transition-colors hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                    onClick={() => run((signal) => getExampleMatch({ signal }))}
                  >
                    Try an example match
                  </button>
                </DropZone>
                <p className="mt-3 max-w-xl text-sm text-content-muted">
                  The example is a real CS2 match with hidden names, from the{' '}
                    <a
                      href="https://huggingface.co/datasets/CS2CD/CS2CD.Counter-Strike_2_Cheat_Detection"
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-sm text-link underline decoration-content-muted underline-offset-4 hover:decoration-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                    >
                      CS2CD dataset
                    </a>{' '}
                    (
                    <a
                      href="https://creativecommons.org/licenses/by/4.0/"
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-sm text-link underline decoration-content-muted underline-offset-4 hover:decoration-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                    >
                      CC BY 4.0
                    </a>
                    , converted to this format).
                </p>
                <p className="mt-3 text-sm text-content-muted">
                  Have your own recording?{' '}
                  <a
                    href="https://github.com/Sriharinesh-Sureshkumar/ARGUS#check-your-own-match"
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-sm text-link underline decoration-content-muted underline-offset-4 hover:decoration-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                  >
                    How to convert it
                  </a>
                </p>
            </>
          )}
          {status === 'processing' && <ProcessingSkeleton />}
          {status === 'error' && <ErrorPanel error={error} onRetry={reset} />}
        </div>
      </section>
      <ExampleFight />
    </div>
    <RifleRack />
    </>
  )
}
