import { NavLink } from 'react-router-dom'

import { EyeMark } from './icons.jsx'

// NavLink adds aria-current="page" to the current page's link. The
// nav-link class (index.css) draws the bar that opens under it.
function linkClass({ isActive }) {
  const base =
    'nav-link flex h-12 items-center text-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button md:h-16'
  return isActive ? `${base} font-semibold text-nav-active` : `${base} text-content-muted hover:text-content`
}

// Wide screens: two links, the badge hanging in the middle, two links.
// Phones: the badge on top and the four links in a row below it.
export default function Navbar() {
  return (
    <header className="relative z-20 bg-table-header">
      <nav
        aria-label="Main"
        className="flex flex-wrap justify-between gap-x-4 px-4 md:grid md:h-16 md:grid-cols-[1fr_auto_1fr] md:gap-x-12"
      >
        <div className="contents md:flex md:justify-end md:gap-10">
          {/* "end" makes Upload active only on "/", not on every page. */}
          <NavLink to="/" end className={linkClass}>Upload</NavLink>
          <NavLink to="/history" className={linkClass}>History</NavLink>
        </div>
        <div className="-order-1 flex w-full justify-center md:order-none md:w-auto">
          <span className="nav-badge flex h-14 items-center gap-2.5 bg-primary-button px-9 pb-1.5 text-3xl font-black text-button-text md:h-[5.25rem] md:pb-3">
            <EyeMark className="h-9 w-9" />
            ARGUS
          </span>
        </div>
        <div className="contents md:flex md:gap-10">
          <NavLink to="/clusters" className={linkClass}>Clusters</NavLink>
          <NavLink to="/aim-check" className={linkClass}>Aim check</NavLink>
        </div>
      </nav>
    </header>
  )
}
