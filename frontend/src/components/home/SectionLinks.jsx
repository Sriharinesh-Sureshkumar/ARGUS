import { Link } from 'react-router-dom'

const MOVE = 'transition-transform duration-500 motion-reduce:transition-none'

function HistoryArt() {
  return (
    <g className="fill-bar-track">
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x={20 + i * 8}
          y={12 + i * 24}
          width="110"
          height="16"
          rx="4"
          className={`${MOVE} group-hover:-translate-x-3 ${i === 0 ? 'fill-content-muted' : ''}`}
          style={{ transitionDelay: `${i * 50}ms` }}
        />
      ))}
    </g>
  )
}

const DOTS = [[0, -14], [13, -4], [8, 12], [-8, 12], [-13, -4], [0, 0]]

function ClustersArt() {
  return [
    ['fill-cluster-indigo', 40, 70],
    ['fill-cluster-gray', 82, 34],
    ['fill-cluster-amber', 124, 72],
  ].map(([fill, x, y]) => (
    <g key={fill} transform={`translate(${x} ${y})`} className={fill}>
      <g className={`scale-140 group-hover:scale-85 ${MOVE}`}>
        {DOTS.map(([cx, cy]) => (
          <circle key={`${cx},${cy}`} cx={cx} cy={cy} r="3.5" />
        ))}
      </g>
    </g>
  ))
}

function AimArt() {
  return (
    <g fill="none" strokeWidth="2" strokeLinecap="round">
      <path d="M14 96C40 92 44 50 66 62S92 84 116 44" pathLength="1" className="aim-path stroke-content-muted" />
      <g transform="translate(116 44)" className="stroke-content">
        <g className={`${MOVE} group-hover:scale-75`}>
          <circle r="16" />
          <path d="M0-24V-10M0 10V24M-24 0H-10M10 0H24" />
        </g>
      </g>
    </g>
  )
}

const SECTIONS = [
  { to: '/history', Art: HistoryArt, title: 'History', text: 'Open or delete a past analysis.' },
  { to: '/clusters', Art: ClustersArt, title: 'Clusters', text: 'See players grouped by play style.' },
  { to: '/aim-check', Art: AimArt, title: 'Aim check', text: 'Look at rifle fights in one CS2 match.' },
]

export default function SectionLinks() {
  return (
    <nav aria-label="Sections" className="grid gap-4 md:grid-cols-3">
      {SECTIONS.map(({ to, Art, title, text }) => (
        <Link
          key={to}
          to={to}
          className="group flex items-center justify-between gap-4 overflow-hidden rounded-lg border border-line bg-surface p-5 transition-colors hover:border-dropzone-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
        >
          <span>
            <span className="block text-xl font-semibold text-content">{title}</span>
            <span className="mt-1 block text-content-muted">{text}</span>
          </span>
          <svg viewBox="0 0 164 110" aria-hidden="true" className="h-24 shrink-0">
            <Art />
          </svg>
        </Link>
      ))}
    </nav>
  )
}
