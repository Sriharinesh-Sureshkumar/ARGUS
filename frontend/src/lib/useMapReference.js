import { useEffect, useState } from 'react'

import { getMapReference } from '../api/clusters.js'

// Background points for ClusterScatter. The map works without them, so a
// failed request just leaves the background empty.
export function useMapReference() {
  const [points, setPoints] = useState([])

  useEffect(() => {
    let ignore = false
    getMapReference()
      .then((data) => {
        if (!ignore) setPoints(data)
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [])

  return points
}
