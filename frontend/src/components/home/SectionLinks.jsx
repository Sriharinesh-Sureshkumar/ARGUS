import { Link } from 'react-router-dom'

import { OPERATORS } from '../../lib/operators.js'

const SECTIONS = [
  { to: '/history', operator: OPERATORS.radio, title: 'History', text: 'Open or delete a past analysis.' },
  { to: '/clusters', operator: OPERATORS.scout, title: 'Clusters', text: 'See players grouped by play style.' },
  { to: '/aim-check', operator: OPERATORS.medic, title: 'Aim check', text: 'Look at rifle fights in one CS2 match.' },
]

export default function SectionLinks() {
  return (
    <nav aria-label="Sections" className="grid gap-4 md:grid-cols-3">
      {SECTIONS.map(({ to, operator, title, text }) => (
        <Link
          key={to}
          to={to}
          className="group relative h-52 overflow-hidden rounded-lg border border-line bg-surface p-5 transition-colors hover:border-dropzone-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
        >
          <img
            src={operator}
            alt=""
            loading="lazy"
            className="absolute top-3 right-3 h-[26rem] max-w-none transition-transform duration-300 group-hover:-translate-y-1.5 motion-reduce:transition-none"
          />
          <span className="relative block text-xl font-semibold text-content">{title}</span>
          <span className="relative mt-1 block w-32 text-content-muted">{text}</span>
        </Link>
      ))}
    </nav>
  )
}
