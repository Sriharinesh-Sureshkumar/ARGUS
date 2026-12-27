import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'

import { isMotionOff, saveSettings, useSettings } from '../lib/settings.js'
import { showToast } from '../lib/toast.js'
import { ChevronDownIcon, MenuIcon, SearchIcon, SettingsIcon } from './icons.jsx'
import Menu, { MenuItem } from './Menu.jsx'
import NavDropdown from './NavDropdown.jsx'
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

const PANEL_ID = 'main-menu-panel'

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

const CLOSE_DELAY_MS = 150

// The main links. Hovering one opens its panel; the small arrow does the same
// for touch and keyboard. Clicking the word itself still opens the page.
function MainLinks() {
  const [openLink, setOpenLink] = useState(null)
  const rootRef = useRef(null)
  const timerRef = useRef(null)
  const close = () => setOpenLink(null)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  useEffect(() => {
    if (openLink === null) return undefined
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpenLink(null)
    }
    function onKeyDown(event) {
      if (event.key !== 'Escape') return
      // Do not leave the focus on a link that disappears.
      const panel = document.getElementById(PANEL_ID)
      if (panel?.contains(document.activeElement)) panel.parentElement.querySelector('button')?.focus()
      setOpenLink(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [openLink])

  return (
    <div
      ref={rootRef}
      className="mr-auto ml-4 hidden gap-5 lg:flex xl:gap-6"
      onBlur={(event) => {
        if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget)) close()
      }}
    >
      {LINKS.map(({ to, label }) => {
        const isOpen = openLink === to
        return (
          <div
            key={to}
            className="relative flex items-center gap-0.5"
            onPointerEnter={(event) => {
              if (event.pointerType !== 'mouse') return
              clearTimeout(timerRef.current)
              setOpenLink(to)
            }}
            onPointerLeave={(event) => {
              if (event.pointerType !== 'mouse') return
              timerRef.current = setTimeout(close, CLOSE_DELAY_MS)
            }}
          >
            {/* "end" makes Upload active only on "/", not on every page. */}
            <NavLink to={to} end={to === '/'} className={linkClass} onClick={close}>{linkContent(label)}</NavLink>
            <button
              type="button"
              aria-label={`More in ${label}`}
              aria-expanded={isOpen}
              aria-controls={isOpen ? PANEL_ID : undefined}
              // With a mouse the panel is already open from hovering.
              onClick={(event) => {
                clearTimeout(timerRef.current)
                setOpenLink(isOpen && event.nativeEvent.pointerType !== 'mouse' ? null : to)
              }}
              className="flex h-9 w-5 items-center justify-center rounded-sm text-content-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
            >
              <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && <NavDropdown section={to} id={PANEL_ID} onClose={close} />}
          </div>
        )
      })}
    </div>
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
          aria-label="ARGUS home"
          onClick={() => window.scrollTo({ top: 0, behavior: isMotionOff() ? 'auto' : 'smooth' })}
          className="flex h-14 items-center rounded-sm text-xl font-bold text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button"
        >
          ARGUS
        </Link>
        <MainLinks />
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Search"
            aria-keyshortcuts="Control+K"
            onClick={() => setSearching(true)}
            className="flex h-9 items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[0.95rem] text-content-muted transition-colors hover:bg-row-highlight hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button xl:w-52"
          >
            <SearchIcon className="h-4 w-4" />
            <span className="hidden xl:inline">Search</span>
            <kbd className="ml-auto hidden font-sans text-xs xl:inline">Ctrl K</kbd>
          </button>
          <Link
            to="/settings"
            aria-label="Settings"
            title="Settings"
            className="hidden h-9 w-9 items-center justify-center rounded-md border border-line bg-surface text-content-muted transition-colors hover:bg-row-highlight hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button lg:flex"
          >
            <SettingsIcon className="h-5 w-5" />
          </Link>
          {signedIn ? (
            <Menu label={`Account: ${name}`} icon={getInitials(name)} className="hidden lg:block">
              {(close) => <AccountItems close={close} />}
            </Menu>
          ) : (
            <Link
              to="/sign-in"
              className="hidden h-9 items-center rounded-md bg-primary-button px-3.5 text-[0.95rem] font-medium text-button-text transition-colors hover:bg-bar-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content focus-visible:ring-offset-2 focus-visible:ring-offset-base lg:flex"
            >
              Sign in
            </Link>
          )}
          <Menu label="Menu" icon={<MenuIcon className="h-5 w-5" />} className="lg:hidden">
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
