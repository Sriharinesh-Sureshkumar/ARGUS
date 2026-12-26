import axios from 'axios'

import { API_BASE_URL } from './client.js'

// GET /clusters -> ClusterResponse (api/schemas.py). analysis_id is
// omitted entirely (not sent as undefined/null) when not given, so the
// backend falls back to its own default (the latest analysis).
export function getClusters({ analysisId, signal } = {}) {
  const params = analysisId == null ? {} : { analysis_id: analysisId }
  return axios.get(`${API_BASE_URL}/clusters`, { params, signal }).then((response) => response.data)
}

// GET /clusters/reference -> { points: [[x, y], ...] }: legit training
// players, drawn as the map background. Same for every analysis, so it is
// fetched once per page load (and again only if that failed).
let referencePromise = null

export function getMapReference() {
  referencePromise ??= axios
    .get(`${API_BASE_URL}/clusters/reference`)
    .then((response) => response.data.points)
    .catch((error) => {
      referencePromise = null
      throw error
    })
  return referencePromise
}
