import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { isMotionOff } from '../lib/settings.js'
import Footer from './Footer.jsx'
import Navbar from './Navbar.jsx'
import ServerWakeNotice from './ServerWakeNotice.jsx'
import Toast from './Toast.jsx'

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
    const behavior = samePage && !isMotionOff() ? 'smooth' : 'auto'
    // A link to one section, such as /help#csv.
    const section = location.hash && document.getElementById(location.hash.slice(1))
    if (section) {
      section.focus({ preventScroll: true })
      section.scrollIntoView({ behavior })
      return
    }
    // Focusing alone scrolls <main> to the top edge and hides the navbar.
    mainRef.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior })
    // The key changes on every click, also on a link to the page already open.
  }, [location.key, location.pathname, location.hash, location.state])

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
        className="page relative mx-auto w-full page-width flex-1 py-10 focus:outline-none"
      >
        <Outlet />
      </main>
      <Footer />
      <Toast />
    </div>
  )
}
