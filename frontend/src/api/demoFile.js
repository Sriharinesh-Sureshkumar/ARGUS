import axios from 'axios'

// A copy of sample_data/demo_players.csv, served with the site itself (public/).
export function getDemoFile({ signal } = {}) {
  return axios
    .get('/demo_players.csv', { responseType: 'blob', signal })
    .then((response) => new File([response.data], 'demo_players.csv', { type: 'text/csv' }))
}
