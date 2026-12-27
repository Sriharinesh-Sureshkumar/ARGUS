import { useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation } from 'react-router-dom'

import { isMotionOff } from './settings.js'

// Pages in menu order, so a move to the right in the menu slides that way too.
const ORDER = ['/', '/upload', '/history', '/clusters', '/aim-check']

function position(pathname) {
  const index = ORDER.indexOf(pathname)
  return index === -1 ? ORDER.length + pathname.split('/').length : index
}

// Returns the location to draw. When the page changes it keeps the old one
// until the browser has captured it, then swaps inside a view transition.
// Browsers without view transitions, and reduced motion, swap at once.
function canAnimate() {
  return Boolean(document.startViewTransition) && !isMotionOff()
}

export function usePageTransition() {
  const location = useLocation()
  const [shown, setShown] = useState(location)
  const swapNow = location.pathname === shown.pathname || !canAnimate()

  useLayoutEffect(() => {
    if (swapNow) return
    const forward = position(location.pathname) >= position(shown.pathname)
    document.documentElement.style.setProperty('--page-shift', forward ? '40px' : '-40px')
    const transition = document.startViewTransition(() => flushSync(() => setShown(location)))
    // A newer page change skips this one; that is fine.
    transition.ready.catch(() => {})
  }, [location, shown, swapNow])

  // Query changes on the same page (sorting, ids) apply straight away.
  return swapNow ? location : shown
}
