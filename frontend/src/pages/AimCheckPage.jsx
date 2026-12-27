import { useEffect, useRef, useState } from 'react'

import { getExampleMatch, uploadTicks } from '../api/aimCheck.js'
import { normalizeError } from '../api/client.js'
import FightView from '../components/aim/FightView.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import DropZone from '../components/upload/DropZone.jsx'
import ProcessingSkeleton from '../components/upload/ProcessingSkeleton.jsx'
import { MAX_UPLOAD_BYTES } from '../config.js'
import { usePageTitle } from '../lib/usePageTitle.js'

const BUTTON =
  'rounded-md border border-line px-4 py-2 font-medium text-content hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button'

const percent = (share) => `${Math.round(share * 100)}%`

function PlayerTable({ result, selectedId, onSelect }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-content-muted">
          <tr>
            <th scope="col" className="py-2 pr-4 font-normal">Player</th>
            <th scope="col" className="py-2 pr-4 font-normal">Aim more unusual than</th>
            <th scope="col" className="py-2 pr-4 font-normal">Headshots</th>
            <th scope="col" className="py-2 font-normal">Rifle fights</th>
          </tr>
        </thead>
        <tbody>
          {result.players.map((p) => (
            <tr key={p.player_id} className={`border-t border-line ${p.player_id === selectedId ? 'bg-row-highlight' : ''}`}>
              <td className="py-2 pr-4 pl-2">
                {p.more_unusual_than === null ? (
                  <span className="font-mono text-content-muted">{p.player_id}</span>
                ) : (
                  <button
                    type="button"
                    aria-pressed={p.player_id === selectedId}
                    onClick={() => onSelect(p.player_id)}
                    className="rounded-sm font-mono text-link underline decoration-content-muted underline-offset-4 hover:decoration-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                  >
                    {p.player_id}
                  </button>
                )}
              </td>
              {p.more_unusual_than === null ? (
                <td colSpan={2} className="py-2 pr-4 text-content-muted">Not enough fights to check</td>
              ) : (
                <>
                  <td className="py-2 pr-4">
                    <div className="flex items-center gap-3">
                      <span className="w-10 font-mono text-content">{Math.floor(p.more_unusual_than)}%</span>
                      <div className="hidden h-2 w-28 overflow-hidden rounded-full bg-bar-track sm:block">
                        <div className="grow-bar h-full rounded-full bg-bar-fill" style={{ width: `${p.more_unusual_than}%` }} />
                      </div>
                    </div>
                  </td>
                  <td className="py-2 pr-4 font-mono text-content">{percent(p.headshot_share)}</td>
                </>
              )}
              <td className="py-2 font-mono text-content">{p.fights_in_file}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PlayerFights({ player, result }) {
  const [index, setIndex] = useState(0)
  const fight = player.fights[index]
  return (
    <div className="mt-6 rounded-lg border border-line bg-surface p-6">
      <h2 className="font-semibold text-content">
        Fights of <span className="font-mono">{player.player_id}</span>
      </h2>
      <p className="mt-1 text-sm text-content-muted">
        The {result.fights_needed} fights that were checked, starting with the one that counted most. Use them to decide what to
        watch in the recording.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {player.fights.map((f, i) => (
          <button
            key={f.tick}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className={`rounded-md border px-3 py-1.5 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button ${
              i === index ? 'border-primary-button text-content' : 'border-line text-content-muted hover:text-content'
            }`}
          >
            <span className="block">Tick {f.tick}</span>
            <span className="block text-xs">
              {Math.round(f.share)}% of score{f.headshot ? ', headshot' : ''}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-6">
        <FightView key={fight.tick} fight={fight} hitMoment={result.hit_moment} perSecond={result.moments_per_second} />
      </div>
    </div>
  )
}

export default function AimCheckPage() {
  usePageTitle('Aim check')

  const [status, setStatus] = useState('idle') // "idle" | "processing" | "error" | "done"
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const controllerRef = useRef(null)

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

  return (
    <section>
      <h1 className="text-2xl font-semibold text-content">Aim check</h1>
      <p className="mt-1 max-w-3xl text-content-muted">
        Compares how players aim during rifle fights with legit players, tick by tick, and shows which moments stood out. It is
        a guide to what to review, not proof of cheating: legit players can look unusual, and careful cheaters can look normal.
      </p>

      <div className="mt-6" aria-live="polite">
        {status === 'idle' && (
          <>
            <DropZone
              onFileSelected={handleFile}
              accept=".npz"
              buttonLabel="Choose a match file"
              hints={['Or drop the file here. It needs to be .npz: convert a CS2 recording (.dem) on your computer first.', 'Max 10 MB, 100 players.']}
            />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className={BUTTON} onClick={() => run((signal) => getExampleMatch({ signal }))}>
                Try an example match
              </button>
              <p className="text-sm text-content-muted">
                A real CS2 match with hidden names, from the{' '}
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
            </div>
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

      {status === 'done' && (
        <>
          <div className="rounded-lg border border-line bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-content">Players in {result.filename}</h2>
              <button type="button" className={BUTTON} onClick={reset}>Check another file</button>
            </div>
            <div className="mt-4">
              <PlayerTable result={result} selectedId={selectedId} onSelect={setSelectedId} />
            </div>
            <p className="mt-4 text-sm text-content-muted">
              Each player is compared with {result.legit_players} legit CS2 players on {result.fights_needed} rifle fights. A
              value of 90% means about 1 in 10 legit players look at least as unusual; it is not the chance that someone cheats.
              Headshots counts first hits to the head in the same fights; half of the legit players are at or below{' '}
              {percent(result.legit_headshot_share)}.
            </p>
          </div>
          {player && <PlayerFights key={player.player_id} player={player} result={result} />}
        </>
      )}
    </section>
  )
}
