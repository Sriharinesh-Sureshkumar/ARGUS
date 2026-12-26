import axios from 'axios'

import { API_BASE_URL } from './client.js'

// GET /player/{playerId}?analysis_id={analysisId} -> PlayerDetailResponse
// (api/schemas.py). First call for a given player computes SHAP
// server-side (seconds, up to ~20s on the free host); later calls are cached and fast.
export function getPlayer(analysisId, playerId, { signal } = {}) {
  return axios
    .get(`${API_BASE_URL}/player/${encodeURIComponent(playerId)}`, {
      params: { analysis_id: analysisId },
      signal,
    })
    .then((response) => response.data)
}

// GET /player/{player_id}/similar -> SimilarPlayersResponse (api/schemas.py)
export function getSimilarPlayers(analysisId, playerId, { signal } = {}) {
  return axios
    .get(`${API_BASE_URL}/player/${encodeURIComponent(playerId)}/similar`, {
      params: { analysis_id: analysisId },
      signal,
    })
    .then((response) => response.data)
}
