import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { getOperator } from '../lib/operators.js'
import Backdrop from './Backdrop.jsx'
import Navbar from './Navbar.jsx'
import ServerWakeNotice from './ServerWakeNotice.jsx'

// Shared page frame. <Outlet /> is where React Router renders the page
// that matches the current URL.
//
// Accessibility: a visually-hidden "skip to main content"
// link (native #fragment focus handles the jump, since <main> has
// tabIndex={-1}); and on every route change, focus moves to <main> so
// screen readers start announcing from the new page's content instead
// of silently leaving focus wherever it was on the old page (e.g. a
// nav link). Each page sets its own document.title via usePageTitle().
export default function Layout() {
  const location = useLocation()
  const mainRef = useRef(null)
  const isUpload = location.pathname === '/'
  // The player page has only a one-line title, so leave room for the operator.
  const titleSpace = location.pathname.includes('/player/') ? 'md:pt-44' : 'md:pt-20'

  useEffect(() => {
    // Focusing alone scrolls <main> to the top edge and hides the navbar.
    mainRef.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [location.pathname, location.search])

  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-primary-button focus-visible:px-4 focus-visible:py-2 focus-visible:font-medium focus-visible:text-button-text"
      >
        Skip to main content
      </a>
      <Backdrop operator={getOperator(location.pathname)} full={isUpload} pageKey={location.pathname} />
      <Navbar />
      <ServerWakeNotice />
      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className={`relative z-10 mx-auto w-full flex-1 px-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-button ${
          isUpload ? 'flex max-w-7xl flex-col justify-end pt-[21rem] pb-10 lg:justify-center lg:py-16' : `max-w-6xl py-8 ${titleSpace}`
        }`}
      >
        <Outlet />
      </main>
      <footer className="relative z-10 border-t border-line bg-table-header text-sm text-content-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-4">
          <p>ARGUS gives a list to review, not a verdict.</p>
          <p>Original characters, made with AI. Not affiliated with Valve.</p>
        </div>
      </footer>
    </div>
  )
}
