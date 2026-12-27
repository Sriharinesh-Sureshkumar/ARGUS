import { Link } from 'react-router-dom'

import { listHistory } from '../api/history.js'
import CsvColumns from '../components/CsvColumns.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Scene from '../components/Scene.jsx'
import SplitPanel, { ListHeader, ListRow } from '../components/SplitPanel.jsx'
import UploadBox from '../components/upload/UploadBox.jsx'
import { formatAnalysisDateTime } from '../lib/dates.js'
import { useLoad } from '../lib/useLoad.js'
import { usePageTitle } from '../lib/usePageTitle.js'

const RECENT = 5
const LINK =
  'rounded-sm text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button'

function RecentUploads() {
  const { status, data } = useLoad('recent', (signal) => listHistory({ signal }))
  return (
    <>
      <ListHeader title="Newest uploads">
        <Link to="/history" className={`text-sm ${LINK}`}>See all</Link>
      </ListHeader>
      {status === 'loading' && <p className="px-2 text-content-muted">Loading...</p>}
      {status === 'error' && <p className="px-2 text-content-muted">The server is not responding.</p>}
      {data?.length === 0 && <p className="px-2 text-content-muted">No uploads yet.</p>}
      <ul className="rise-list space-y-1">
        {data?.slice(0, RECENT).map((u) => (
          <li key={u.analysis_id}>
            <ListRow
              to={`/results/${u.analysis_id}`}
              title={u.csv_filename || `Analysis #${u.analysis_id}`}
              note={formatAnalysisDateTime(u.created_at)}
              value={u.player_count}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

export default function UploadPage() {
  usePageTitle('Upload')

  return (
    <>
      <Scene name="upload" short />
      <PageHeader title="Upload players">Choose a CSV file with one row per player. The ranked list opens when it is ready.</PageHeader>
      <SplitPanel label="Upload" listLast list={<RecentUploads />}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 py-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section>
            <h2 className="mb-4 text-2xl font-semibold text-content">Your file</h2>
            <UploadBox />
          </section>
          <section>
            <h2 className="text-2xl font-semibold text-content">What the file needs</h2>
            <p className="mt-1 mb-4 text-content-muted">
              These 12 columns. <a href="/demo_players.csv" download className={LINK}>Download the demo file</a> to see one.
            </p>
            <CsvColumns />
          </section>
        </div>
      </SplitPanel>
      <p className="mt-4 text-content-muted">
        Want to check a CS2 recording instead? Use <Link to="/aim-check" className={LINK}>Aim check</Link>.
      </p>
    </>
  )
}
