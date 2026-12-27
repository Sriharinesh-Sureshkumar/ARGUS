import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'

import { saveSettings, useSettings } from '../lib/settings.js'
import { showToast } from '../lib/toast.js'
import { MenuIcon, SearchIcon } from './icons.jsx'
import Menu, { MenuItem } from './Menu.jsx'
import SearchDialog from './SearchDialog.jsx'

// NavLink adds aria-current="page" to the current page's link.
function linkClass({ isActive }) {
  const base =
    'relative flex h-14 items-center rounded-sm text-[1.05rem] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button'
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

const LINKS = [
  { to: '/', label: 'Upload' },
  { to: '/history', label: 'History' },
  { to: '/clusters', label: 'Clusters' },
  { to: '/aim-check', label: 'Aim check' },
]

function getInitials(name) {
  const words = name.trim().split(/\s+/)
  return [words[0], words.length > 1 ? words.at(-1) : ''].map((w) => [...w][0] ?? '').join('').toUpperCase()
}

function signOut() {
  saveSettings({ signedIn: false })
  showToast('Signed out.')
}

function AccountItems({ close }) {
  const { signedIn, name } = useSettings()
  return (
    <>
      {signedIn && (
        <div className="mb-1 border-b border-line px-3 pt-1.5 pb-2.5">
          <p className="truncate font-semibold text-content">{name}</p>
          <p className="text-sm text-content-muted">Preview account</p>
        </div>
      )}
      <MenuItem to="/settings" onClick={close}>Settings</MenuItem>
      <MenuItem to="/help" onClick={close}>Help</MenuItem>
      {signedIn ? (
        <MenuItem onClick={() => { close(); signOut() }}>Sign out</MenuItem>
      ) : (
        <MenuItem to="/sign-in" onClick={close}>Sign in</MenuItem>
      )}
    </>
  )
}

export default function Navbar() {
  const { signedIn, name } = useSettings()
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearching(true)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <header className="site-header relative z-20 border-b border-line">
      <nav aria-label="Main" className="mx-auto flex page-width items-center justify-between gap-6">
        <Link
          to="/"
          className="flex h-14 items-center rounded-sm text-xl font-bold text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button"
        >
          ARGUS
        </Link>
        <div className="mr-auto ml-4 hidden gap-7 md:flex">
          {/* "end" makes Upload active only on "/", not on every page. */}
          {LINKS.map(({ to, label }) => (
            <NavLink key={to} to={to} end={to === '/'} className={linkClass}>{linkContent(label)}</NavLink>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Search"
            aria-keyshortcuts="Control+K"
            onClick={() => setSearching(true)}
            className="flex h-9 items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[0.95rem] text-content-muted transition-colors hover:bg-row-highlight hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button lg:w-52"
          >
            <SearchIcon className="h-4 w-4" />
            <span className="hidden lg:inline">Search</span>
            <kbd className="ml-auto hidden font-sans text-xs lg:inline">Ctrl K</kbd>
          </button>
          {signedIn ? (
            <Menu label={`Account: ${name}`} icon={getInitials(name)} className="hidden md:block">
              {(close) => <AccountItems close={close} />}
            </Menu>
          ) : (
            <Link
              to="/sign-in"
              className="hidden h-9 items-center rounded-md bg-primary-button px-3.5 text-[0.95rem] font-medium text-button-text transition-colors hover:bg-bar-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content focus-visible:ring-offset-2 focus-visible:ring-offset-base md:flex"
            >
              Sign in
            </Link>
          )}
          <Menu label="Menu" icon={<MenuIcon className="h-5 w-5" />} className="md:hidden">
            {(close) => (
              <>
                <div className="mb-1 border-b border-line pb-1">
                  {LINKS.map(({ to, label }) => (
                    <MenuItem key={to} to={to} onClick={close}>{label}</MenuItem>
                  ))}
                </div>
                <AccountItems close={close} />
              </>
            )}
          </Menu>
        </div>
      </nav>
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
    </header>
  )
}
