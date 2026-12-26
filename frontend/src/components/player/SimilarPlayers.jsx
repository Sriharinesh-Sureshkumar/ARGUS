import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { getSimilarPlayers } from '../../api/player.js'

// The players in the same upload with the most similar behaviour. Similar
// play is not evidence of cheating, so scores are shown without judgement.
export default function SimilarPlayers({ analysisId, playerId }) {
  const key = `${analysisId}:${playerId}`
  const [result, setResult] = useState({ key: null, players: null })

  useEffect(() => {
    let ignore = false
    const controller = new AbortController()

    getSimilarPlayers(analysisId, playerId, { signal: controller.signal })
      .then((data) => {
        if (!ignore) setResult({ key, players: data.players })
      })
      .catch(() => {
        if (!ignore) setResult({ key, players: null })
      })

    return () => {
      ignore = true
      controller.abort()
    }
  }, [analysisId, playerId, key])

  if (result.key !== key) return <p className="text-content-muted">Finding similar players...</p>
  if (result.players === null) return <p className="text-content-muted">Similar players could not be loaded.</p>
  if (result.players.length === 0) {
    return <p className="text-content-muted">There are no other players in this upload to compare with.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-content-muted">
          <tr>
            <th scope="col" className="py-2 pr-4 font-normal">Player</th>
            <th scope="col" className="py-2 pr-4 font-normal">Rank</th>
            <th scope="col" className="py-2 pr-4 font-normal">Suspicion score</th>
            <th scope="col" className="py-2 font-normal">Play style</th>
          </tr>
        </thead>
        <tbody>
          {result.players.map((p) => (
            <tr key={p.player_id} className="border-t border-line">
              <td className="py-2 pr-4">
                <Link
                  to={`/results/${analysisId}/player/${encodeURIComponent(p.player_id)}`}
                  className="rounded-sm font-mono text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                >
                  {p.player_id}
                </Link>
              </td>
              <td className="py-2 pr-4 font-mono text-content">{p.rank}</td>
              <td className="py-2 pr-4 font-mono text-content">{p.ensemble_score.toFixed(2)}</td>
              <td className="py-2 text-content">{p.archetype_name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
