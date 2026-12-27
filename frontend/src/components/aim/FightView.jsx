import { useState } from 'react'

const WIDTH = 640
const HEIGHT = 250
const PAD = { top: 12, right: 12, bottom: 40, left: 56 }
// The drawing shrinks with the screen, so its text starts larger on phones.
const LABEL = 'fill-content-muted text-[20px] sm:text-[11px]'
const PATH_SIZE = 280
const PATH_PAD = 16

function seconds(index, hitMoment, perSecond) {
  const value = (index - hitMoment) / perSecond
  return `${value > 0 ? '+' : value < 0 ? '-' : ''}${Math.abs(value).toFixed(2)} s`
}

// Bars: how much each moment added to (above the line) or took off (below)
// the player's score. Dots under the bars mark shots.
function Timeline({ fight, hitMoment, perSecond, selected, onSelect }) {
  const count = fight.moments.length
  const high = Math.max(0.1, ...fight.moments)
  const low = Math.min(0, ...fight.moments)
  const plotWidth = WIDTH - PAD.left - PAD.right
  const plotHeight = HEIGHT - PAD.top - PAD.bottom
  const step = plotWidth / count
  const x = (i) => PAD.left + i * step
  const y = (v) => PAD.top + ((high - v) / (high - low)) * plotHeight
  const labels = [0, hitMoment / 2, hitMoment, (hitMoment + count) / 2]

  function handlePointer(event) {
    const box = event.currentTarget.getBoundingClientRect()
    const position = ((event.clientX - box.left) / box.width) * WIDTH - PAD.left
    onSelect(Math.min(count - 1, Math.max(0, Math.floor(position / step))))
  }

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-auto w-full cursor-crosshair"
      role="img"
      aria-label="How much each moment of the fight added to the score. Use the slider below to read values."
      onPointerMove={handlePointer}
      onPointerDown={handlePointer}
    >
      <rect x={x(selected)} y={PAD.top} width={step} height={plotHeight} className="fill-row-highlight" />
      {[high, 0].map((v) => (
        <text key={v} x={PAD.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle" className={LABEL}>
          {v === 0 ? '0' : `${v.toFixed(1)}%`}
        </text>
      ))}
      {fight.moments.map((v, i) => (
        <rect
          key={i}
          x={x(i) + 1}
          y={y(Math.max(v, 0))}
          width={step - 2}
          height={Math.max(0.5, Math.abs(y(v) - y(0)))}
          className={v >= 0 ? 'fill-bar-fill' : 'fill-content-muted'}
        />
      ))}
      <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} className="stroke-content-muted" strokeWidth="1" />
      {fight.fired.map(
        (fired, i) =>
          fired && <circle key={i} cx={x(i) + step / 2} cy={PAD.top + plotHeight + 6} r="2.5" className="fill-link" />,
      )}
      {labels.map((i) => (
        <text key={i} x={x(i) + step / 2} y={HEIGHT - 4} textAnchor="middle" className={LABEL}>
          {i === hitMoment ? 'first hit' : seconds(i, hitMoment, perSecond)}
        </text>
      ))}
    </svg>
  )
}

// The crosshair's path seen from the opponent, who is fixed at the centre.
function CrosshairPath({ fight, hitMoment, selected }) {
  const reach = Math.max(3, ...fight.across.map(Math.abs), ...fight.up.map(Math.abs))
  const scale = (PATH_SIZE / 2 - PATH_PAD) / reach
  const px = (v) => PATH_SIZE / 2 + v * scale
  const py = (v) => PATH_SIZE / 2 - v * scale
  const points = (from, to) =>
    fight.across.slice(from, to).map((v, i) => `${px(v).toFixed(1)},${py(fight.up[from + i]).toFixed(1)}`).join(' ')

  return (
    <svg viewBox={`0 0 ${PATH_SIZE} ${PATH_SIZE}`} className="h-auto w-full max-w-72 2xl:max-w-96" role="img"
      aria-label={`Path of the crosshair around the opponent. The edge of the picture is ${reach.toFixed(0)} degrees away.`}>
      <line x1={PATH_PAD} x2={PATH_SIZE - PATH_PAD} y1={PATH_SIZE / 2} y2={PATH_SIZE / 2} className="stroke-line" />
      <line y1={PATH_PAD} y2={PATH_SIZE - PATH_PAD} x1={PATH_SIZE / 2} x2={PATH_SIZE / 2} className="stroke-line" />
      <polyline points={points(0, hitMoment + 1)} fill="none" strokeWidth="2" strokeLinejoin="round" className="stroke-bar-fill" />
      <polyline points={points(hitMoment)} fill="none" strokeWidth="2" strokeLinejoin="round" className="stroke-content-muted" />
      {fight.fired.map(
        (fired, i) => fired && <circle key={i} cx={px(fight.across[i])} cy={py(fight.up[i])} r="3" className="fill-link" />,
      )}
      <circle cx={px(fight.across[selected])} cy={py(fight.up[selected])} r="7" fill="none" strokeWidth="2" className="stroke-content" />
      <text x={PATH_SIZE - PATH_PAD} y={PATH_SIZE / 2 - 6} textAnchor="end" className="fill-content-muted text-[11px]">
        {reach.toFixed(0)}&deg;
      </text>
    </svg>
  )
}

export default function FightView({ fight, hitMoment, perSecond }) {
  const [selected, setSelected] = useState(hitMoment)
  const sliderId = `moment-${fight.tick}`

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_18rem] 2xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
      <div>
        <h4 className="text-sm text-content">What added to the score, moment by moment</h4>
        <div className="mt-2">
          <Timeline fight={fight} hitMoment={hitMoment} perSecond={perSecond} selected={selected} onSelect={setSelected} />
        </div>
        <label htmlFor={sliderId} className="sr-only">Moment in the fight</label>
        <input
          id={sliderId}
          type="range"
          min="0"
          max={fight.moments.length - 1}
          value={selected}
          onChange={(event) => setSelected(Number(event.target.value))}
          aria-valuetext={seconds(selected, hitMoment, perSecond)}
          className="w-full accent-primary-button"
        />
        <p className="text-sm text-content-muted" aria-live="off">
          <span className="font-mono text-content">{seconds(selected, hitMoment, perSecond)}</span>
          {': '}
          {fight.moments[selected] < 0 ? 'took off' : 'added'}{' '}
          <span className="font-mono text-content">{Math.abs(fight.moments[selected]).toFixed(2)}%</span> of the score,
          crosshair <span className="font-mono text-content">{Math.hypot(fight.across[selected], fight.up[selected]).toFixed(1)}&deg;</span>{' '}
          from the opponent&apos;s eyes{fight.fired[selected] ? ', shot fired' : ''}
        </p>
      </div>
      <div>
        <h4 className="text-sm text-content">Crosshair path around the opponent</h4>
        <div className="mt-2">
          <CrosshairPath fight={fight} hitMoment={hitMoment} selected={selected} />
        </div>
        <ul className="mt-2 space-y-1 text-xs text-content-muted">
          <li><span className="mr-2 inline-block h-0.5 w-4 bg-bar-fill align-middle" />before the first hit</li>
          <li><span className="mr-2 inline-block h-0.5 w-4 bg-content-muted align-middle" />after it</li>
          <li><span className="mr-3 ml-1 inline-block h-2 w-2 rounded-full bg-link align-middle" />shot</li>
        </ul>
      </div>
    </div>
  )
}
