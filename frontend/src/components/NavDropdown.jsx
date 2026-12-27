import { Link } from 'react-router-dom'

import { listHistory } from '../api/history.js'
import { getClusterStyle } from '../lib/clusters.js'
import { formatAnalysisDateTime } from '../lib/dates.js'
import { REPO_URL } from '../lib/links.js'
import { useLoad } from '../lib/useLoad.js'

const ITEM =
  'flex items-start gap-3 rounded-md px-3 py-2 transition-colors hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button'
const RECENT = 3

function Item({ title, note, to, href, download, dot, onClose }) {
  const content = (
    <>
      {dot && <span className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />}
      <span className="min-w-0">
        <span className="block truncate text-content">{title}</span>
        <span className="block truncate text-sm text-content-muted">{note}</span>
      </span>
    </>
  )
  if (to) return <Link to={to} onClick={onClose} className={ITEM}>{content}</Link>
  const newTab = download ? {} : { target: '_blank', rel: 'noreferrer' }
  return <a href={href} download={download} {...newTab} onClick={onClose} className={ITEM}>{content}</a>
}

function UploadItems({ onClose }) {
  return (
    <>
      <Item title="Upload a CSV" note="Rank a group of players" to="/upload" onClose={onClose} />
      <Item title="Download the demo file" note="124 players to try" href="/demo_players.csv" download onClose={onClose} />
      <Item title="CSV format" note="The 12 columns a file needs" to="/help#csv" onClose={onClose} />
      <Item title="What the score means" note="And what it does not" to="/help#score" onClose={onClose} />
    </>
  )
}

function HistoryItems({ onClose }) {
  const { status, data } = useLoad('recent', (signal) => listHistory({ signal }))
  return (
    <>
      <Item title="All uploads" note="Open or delete a past upload" to="/history" onClose={onClose} />
      <p className="mt-1 border-t border-line px-3 pt-2.5 pb-1 text-sm text-content-muted">Newest</p>
      {data?.slice(0, RECENT).map((u) => (
        <Item
          key={u.analysis_id}
          title={u.csv_filename || `Analysis #${u.analysis_id}`}
          note={`${u.player_count} players, ${formatAnalysisDateTime(u.created_at)}`}
          to={`/results/${u.analysis_id}`}
          onClose={onClose}
        />
      ))}
      {!data?.length && (
        <p className="px-3 pb-2 text-content-muted">
          {status === 'loading' ? 'Loading...' : status === 'error' ? 'The server is not responding.' : 'No uploads yet.'}
        </p>
      )}
    </>
  )
}

function ClusterItems({ onClose }) {
  const style = (id) => ({ to: `/clusters?style=${id}`, dot: getClusterStyle(id).dot, onClose })
  return (
    <>
      <Item title="All players" note="The whole player map" to="/clusters" onClose={onClose} />
      <Item title="Average Player" note="Near the middle in everything" {...style(0)} />
      <Item title="Precise, Low-Volume Shooter" note="Fires less, hits more" {...style(1)} />
      <Item title="High-Volume, Erratic Shooter" note="Fires a lot, with big aim swings" {...style(2)} />
    </>
  )
}

function AimItems({ onClose }) {
  return (
    <>
      <Item title="Check a match" note="Look at rifle fights in one match" to="/aim-check" onClose={onClose} />
      <Item title="What you need" note="File type and number of fights" to="/help#aim" onClose={onClose} />
      <Item title="Convert a recording" note="Guide on GitHub" href={`${REPO_URL}#check-your-own-match`} onClose={onClose} />
    </>
  )
}

const ITEMS = { '/upload': UploadItems, '/history': HistoryItems, '/clusters': ClusterItems, '/aim-check': AimItems }

// The panel under one link of the main menu. The padding on top joins it to the
// link, so the mouse can move down without leaving.
export default function NavDropdown({ section, id, onClose }) {
  const Items = ITEMS[section]
  return (
    <div id={id} className="absolute top-full -left-3 z-30 w-72 pt-1.5">
      <div className="menu-in origin-top rounded-lg border border-line bg-surface p-1.5 shadow-lg">
        <Items onClose={onClose} />
      </div>
    </div>
  )
}
