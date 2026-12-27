import { useEffect, useState } from 'react'

import { normalizeError } from '../api/client.js'

// Loads data for a key and remembers it while the page is open, so going back
// to an earlier item is instant. load(signal) returns a promise. Nothing is
// kept between pages: the server can restart and reuse its ids.
export function useLoad(key, load) {
  const [entries, setEntries] = useState({})
  const entry = key === null ? undefined : entries[key]
  const isMissing = key !== null && !entry

  useEffect(() => {
    if (!isMissing) return undefined
    let ignore = false
    const controller = new AbortController()
    const save = (value) => {
      if (!ignore) setEntries((prev) => ({ ...prev, [key]: value }))
    }

    load(controller.signal)
      .then((data) => save({ status: 'ready', data, error: null }))
      .catch(async (err) => {
        const error = await normalizeError(err)
        if (error !== null) save({ status: 'error', data: null, error })
      })

    return () => {
      ignore = true
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load is described fully by key
  }, [key, isMissing])

  function retry() {
    setEntries((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  return { ...(entry ?? { status: 'loading', data: null, error: null }), retry }
}
