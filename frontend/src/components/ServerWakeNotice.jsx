import { useEffect, useState } from 'react'

import { getHealth } from '../api/client.js'

// The free backend host sleeps when idle and takes a while to wake. Ask
// /health on load and, if it does not answer quickly, say so until it does.
const SHOW_AFTER_MS = 3000
const RETRY_MS = 5000
const GIVE_UP_AFTER_MS = 5 * 60 * 1000

const MESSAGES = {
  waking: 'Server is waking up, this can take a minute or more.',
  unreachable: 'The server is not responding. Please try again later.',
}

export default function ServerWakeNotice() {
  const [state, setState] = useState(null) // null | 'waking' | 'unreachable'

  useEffect(() => {
    let stopped = false
    let retryTimer
    const startedAt = Date.now()
    const showTimer = setTimeout(() => setState('waking'), SHOW_AFTER_MS)

    async function check() {
      try {
        await getHealth()
        if (stopped) return
        clearTimeout(showTimer)
        setState(null)
      } catch {
        if (stopped) return
        if (Date.now() - startedAt >= GIVE_UP_AFTER_MS) {
          setState('unreachable')
          return
        }
        retryTimer = setTimeout(check, RETRY_MS)
      }
    }
    check()

    return () => {
      stopped = true
      clearTimeout(showTimer)
      clearTimeout(retryTimer)
    }
  }, [])

  // The live region stays mounted so screen readers announce the change.
  return (
    <div role="status">
      {state && (
        <p className="border-b border-line bg-tooltip-bg px-4 py-2 text-center text-sm text-content">
          {MESSAGES[state]}
        </p>
      )}
    </div>
  )
}
