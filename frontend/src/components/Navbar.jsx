import { NavLink } from 'react-router-dom'

// NavLink adds aria-current="page" to the current page's link.
function linkClass({ isActive }) {
  const base =
    'relative flex h-12 items-center rounded-sm text-[0.95rem] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button sm:h-14 sm:text-[1.05rem]'
  return isActive ? `${base} text-nav-active` : `${base} text-content-muted hover:text-content`
}

// The line under the current page. It has one name for the whole menu, so the
// page transition slides it from the old link to the new one.
function linkContent(label) {
  return ({ isActive }) => (
    <>
      {label}
      {isActive && <span className="nav-mark absolute inset-x-0 bottom-0 h-0.5 bg-nav-active" />}
    </>
  )
}

export default function Navbar() {
  return (
    <header className="site-header border-b border-line">
      <nav aria-label="Main" className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4">
        <span className="text-lg font-bold text-content sm:text-xl">ARGUS</span>
        <div className="flex gap-3.5 sm:gap-8">
          {/* "end" makes Upload active only on "/", not on every page. */}
          <NavLink to="/" end className={linkClass}>{linkContent('Upload')}</NavLink>
          <NavLink to="/history" className={linkClass}>{linkContent('History')}</NavLink>
          <NavLink to="/clusters" className={linkClass}>{linkContent('Clusters')}</NavLink>
          <NavLink to="/aim-check" className={linkClass}>{linkContent('Aim check')}</NavLink>
        </div>
      </nav>
    </header>
  )
}
