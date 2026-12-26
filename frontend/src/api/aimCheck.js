import axios from 'axios'

import { API_BASE_URL } from './client.js'

// POST /aim-check: per-tick rifle fights (.npz) -> AimCheckResponse
// (api/schemas.py). Same long timeout as uploadCsv: the free host may
// still be waking up.
export function uploadTicks(file, { signal } = {}) {
  const formData = new FormData()
  formData.append('file', file)
  return axios.post(`${API_BASE_URL}/aim-check`, formData, { timeout: 600000, signal }).then((response) => response.data)
}

// The example match is served with the site itself (public/).
export function getExampleMatch({ signal } = {}) {
  return axios
    .get('/example_match.npz', { responseType: 'blob', signal })
    .then((response) => new File([response.data], 'example_match.npz'))
}
