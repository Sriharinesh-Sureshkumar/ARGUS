import { NavLink } from 'react-router-dom'

// NavLink adds aria-current="page" to the current page's link.
function linkClass({ isActive }) {
  const base =
    'flex h-12 items-center rounded-sm text-[0.95rem] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button sm:h-14 sm:text-[1.05rem]'
  return isActive
    ? `${base} text-nav-active underline decoration-2 underline-offset-8`
    : `${base} text-content-muted hover:text-content`
}

export default function Navbar() {
  return (
    <header className="border-b border-line">
      <nav aria-label="Main" className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4">
        <span className="text-lg font-bold text-content sm:text-xl">ARGUS</span>
        <div className="flex gap-3.5 sm:gap-8">
          {/* "end" makes Upload active only on "/", not on every page. */}
          <NavLink to="/" end className={linkClass}>Upload</NavLink>
          <NavLink to="/history" className={linkClass}>History</NavLink>
          <NavLink to="/clusters" className={linkClass}>Clusters</NavLink>
          <NavLink to="/aim-check" className={linkClass}>Aim check</NavLink>
        </div>
      </nav>
    </header>
  )
}
