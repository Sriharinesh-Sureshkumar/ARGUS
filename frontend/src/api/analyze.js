import axios from 'axios'

import { API_BASE_URL } from './client.js'

// POST /analyze: upload a player-stats CSV for scoring. 10 minute timeout:
// scoring is fast once the backend is warm, but an upload sent while the
// free host is still waking up has to wait for it (about 4 minutes of
// startup measured at 0.1 CPU), and large batches take longer too.
export function uploadCsv(file, { onUploadProgress, signal } = {}) {
  const formData = new FormData()
  formData.append('file', file)

  return axios
    .post(`${API_BASE_URL}/analyze`, formData, {
      timeout: 600000,
      signal,
      onUploadProgress: (event) => {
        if (!onUploadProgress || !event.total) return
        onUploadProgress(Math.round((event.loaded / event.total) * 100))
      },
    })
    .then((response) => response.data)
}
