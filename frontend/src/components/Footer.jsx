import { Link } from 'react-router-dom'

import { ISSUES_URL, REPO_URL } from '../lib/links.js'

const COLUMNS = [
  {
    title: 'Use ARGUS',
    links: [
      { label: 'Home', to: '/' },
      { label: 'Upload', to: '/upload' },
      { label: 'History', to: '/history' },
      { label: 'Clusters', to: '/clusters' },
      { label: 'Aim check', to: '/aim-check' },
    ],
  },
  {
    title: 'Help',
    links: [
      { label: 'Common questions', to: '/help' },
      { label: 'CSV format', to: '/help#csv' },
      { label: 'Report a problem', href: ISSUES_URL },
    ],
  },
  {
    title: 'Project',
    links: [
      { label: 'About', to: '/about' },
      { label: 'Source code', href: REPO_URL },
      { label: 'Privacy', to: '/privacy' },
      { label: 'Terms of use', to: '/terms' },
    ],
  },
]

const LINK =
  'rounded-sm transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button'

export default function Footer() {
  return (
    <footer className="site-footer border-t border-line text-content-muted">
      <div className="mx-auto grid page-width grid-cols-2 gap-x-6 gap-y-8 py-10 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <p className="text-xl font-bold text-content">ARGUS</p>
          <p className="mt-2 max-w-xs">A list to review, not a verdict.</p>
        </div>
        {COLUMNS.map(({ title, links }) => (
          <nav key={title} aria-label={title}>
            <h2 className="font-semibold text-content">{title}</h2>
            <ul className="mt-3 space-y-2">
              {links.map(({ label, to, href }) => (
                <li key={label}>
                  {to ? (
                    <Link to={to} className={LINK}>{label}</Link>
                  ) : (
                    <a href={href} target="_blank" rel="noreferrer" className={LINK}>
                      {label}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <p className="col-span-full border-t border-line pt-5 text-sm">A student project. Not affiliated with Valve.</p>
      </div>
    </footer>
  )
}
