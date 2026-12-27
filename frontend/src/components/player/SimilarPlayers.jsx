import { getSimilarPlayers } from '../../api/player.js'
import { useLoad } from '../../lib/useLoad.js'
import InfoDisclosure from '../InfoDisclosure.jsx'
import { ListHeader, ListRow } from '../SplitPanel.jsx'

const INFO_TEXT =
  'The players in this upload whose behaviour is closest to this one, as summarised by the autoencoder. Playing alike is not evidence of cheating.'

// The players in the same upload with the most similar behaviour. Similar
// play is not evidence of cheating, so scores are shown without judgement.
export default function SimilarPlayers({ analysisId, playerId }) {
  const { status, data } = useLoad(`${analysisId}:${playerId}`, (signal) => getSimilarPlayers(analysisId, playerId, { signal }))

  return (
    <>
      <ListHeader title="Most similar players">
        <InfoDisclosure text={INFO_TEXT} alignRight />
      </ListHeader>
      {status === 'loading' && <p className="px-2 text-content-muted">Finding similar players...</p>}
      {status === 'error' && <p className="px-2 text-content-muted">Similar players could not be loaded.</p>}
      {status === 'ready' && data.players.length === 0 && (
        <p className="px-2 text-content-muted">There are no other players in this upload to compare with.</p>
      )}
      {status === 'ready' && (
        <ul className="rise-list space-y-1">
          {data.players.map((p) => (
            <li key={p.player_id}>
              <ListRow
                to={`/results/${analysisId}/player/${encodeURIComponent(p.player_id)}`}
                title={p.player_id}
                note={`Rank ${p.rank}, ${p.archetype_name}`}
                value={p.ensemble_score.toFixed(2)}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
