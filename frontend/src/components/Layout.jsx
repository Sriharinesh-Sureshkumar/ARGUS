import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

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
  const lastPathRef = useRef(null)

  useEffect(() => {
    // Picking an item in a list also changes the address; stay where we are.
    const samePage = lastPathRef.current === location.pathname
    lastPathRef.current = location.pathname
    if (samePage && location.state?.keepPlace) return
    // Focusing alone scrolls <main> to the top edge and hides the navbar.
    mainRef.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [location.pathname, location.search, location.state])

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-primary-button focus-visible:px-4 focus-visible:py-2 focus-visible:font-medium focus-visible:text-button-text"
      >
        Skip to main content
      </a>
      <Navbar />
      <ServerWakeNotice />
      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className="page mx-auto w-full max-w-7xl flex-1 px-4 py-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
      >
        <Outlet />
      </main>
      <footer className="site-footer border-t border-line text-sm text-content-muted">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-4">
          <p>ARGUS gives a list to review, not a verdict.</p>
          <p>A student project. Not affiliated with Valve.</p>
        </div>
      </footer>
    </div>
  )
}
