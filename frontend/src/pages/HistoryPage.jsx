import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { deleteAnalysis, listHistory } from '../api/history.js'
import { normalizeError } from '../api/client.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import AnalysisCard from '../components/history/AnalysisCard.jsx'
import { DocumentIcon, TrashIcon } from '../components/icons.jsx'
import PageHeader from '../components/PageHeader.jsx'
import PanelSkeleton from '../components/PanelSkeleton.jsx'
import Pagination from '../components/results/Pagination.jsx'
import SplitPanel, { ListHeader, ListRow } from '../components/SplitPanel.jsx'
import { PRIMARY_BUTTON } from '../lib/buttons.js'
import { formatAnalysisDateTime } from '../lib/dates.js'
import { useSettings } from '../lib/settings.js'
import { showDetail } from '../lib/showDetail.js'
import { usePageTitle } from '../lib/usePageTitle.js'


function getFilename(item) {
  return item.csv_filename || `Analysis #${item.analysis_id}`
}

function toComparableDate(createdAt) {
  return new Date(createdAt.endsWith('Z') ? createdAt : `${createdAt}Z`).getTime()
}

const byDate = (a, b) => toComparableDate(a.created_at) - toComparableDate(b.created_at)
const SORTS = {
  newest: { label: 'Newest', compare: (a, b) => byDate(b, a) },
  oldest: { label: 'Oldest', compare: byDate },
  name: { label: 'File name', compare: (a, b) => getFilename(a).localeCompare(getFilename(b)) || byDate(b, a) },
  most: { label: 'Most players', compare: (a, b) => b.player_count - a.player_count || byDate(b, a) },
  fewest: { label: 'Fewest players', compare: (a, b) => a.player_count - b.player_count || byDate(b, a) },
}

export default function HistoryPage() {
  usePageTitle('History')

  // result.key identifies which retryKey the data/error below belong
  // to -- compared against requestKey during render (isLoading) the
  // same way ResultsPage/ClustersPage derive loading/ready/error, so
  // the effect only ever sets state from its .then()/.catch().
  const [retryKey, setRetryKey] = useState(0)
  const [result, setResult] = useState({ key: null, data: null, error: null })
  const { rows: pageSize } = useSettings()
  const [sortName, setSortName] = useState('newest')
  const [selectedId, setSelectedId] = useState(null) // null: the first in the list
  const detailRef = useRef(null)
  const [page, setPage] = useState(1)

  const [deleteTarget, setDeleteTarget] = useState(null) // the HistoryItem being confirmed, or null
  const [deleteStatus, setDeleteStatus] = useState('idle') // idle | pending | error
  const [deleteError, setDeleteError] = useState(null)
  const [announcement, setAnnouncement] = useState('')

  const requestKey = retryKey

  useEffect(() => {
    let ignore = false
    const controller = new AbortController()

    listHistory({ signal: controller.signal })
      .then((data) => {
        if (ignore) return
        setResult({ key: requestKey, data, error: null })
      })
      .catch(async (err) => {
        if (ignore) return
        const normalized = await normalizeError(err)
        if (normalized === null) return
        setResult({ key: requestKey, data: null, error: normalized })
      })

    return () => {
      ignore = true
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- requestKey is derived from retryKey
  }, [requestKey])

  const isLoading = result.key !== requestKey

  function openDeleteDialog(item) {
    setDeleteTarget(item)
    setDeleteStatus('idle')
    setDeleteError(null)
  }

  function closeDeleteDialog() {
    if (deleteStatus === 'pending') return
    setDeleteTarget(null)
    setDeleteStatus('idle')
    setDeleteError(null)
  }

  function removeRowAndClose(analysisId) {
    setResult((prev) => ({ ...prev, data: prev.data.filter((item) => item.analysis_id !== analysisId) }))
    setDeleteTarget(null)
    setDeleteStatus('idle')
    setDeleteError(null)
    // Clear-then-set on a tick guarantees a DOM text change even if a
    // previous delete announced the exact same sentence, so assistive
    // tech always re-announces it.
    setAnnouncement('')
    setTimeout(() => setAnnouncement('Analysis deleted'), 0)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleteStatus('pending')
    setDeleteError(null)
    try {
      await deleteAnalysis(deleteTarget.analysis_id)
      removeRowAndClose(deleteTarget.analysis_id)
    } catch (err) {
      const normalized = await normalizeError(err)
      if (normalized === null) return
      if (normalized.code === 'analysis_not_found') {
        // Already gone -- that's a successful outcome from the user's
        // point of view, not an error to show.
        removeRowAndClose(deleteTarget.analysis_id)
        return
      }
      setDeleteStatus('error')
      setDeleteError(normalized)
    }
  }

  if (isLoading) {
    return <PanelSkeleton />
  }

  if (result.error) {
    return (
      <>
        <h1 className="sr-only">History</h1>
        <ErrorPanel error={result.error} onRetry={() => setRetryKey((k) => k + 1)} />
      </>
    )
  }

  const items = result.data

  const sorted = items.toSorted(SORTS[sortName].compare)
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const startIdx = (currentPage - 1) * pageSize
  const pageItems = sorted.slice(startIdx, startIdx + pageSize)

  const selected = items.find((item) => item.analysis_id === selectedId) ?? sorted[0]

  return (
    <>
      <PageHeader title="History">Past uploads. Everyone who opens this site sees the same list.</PageHeader>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-line bg-surface p-16 text-center">
          <DocumentIcon className="h-10 w-10 text-content-muted" />
          <h2 className="text-xl font-semibold text-content">No analyses yet</h2>
          <p className="text-content-muted">Upload a player-stats CSV to get started.</p>
          <Link to="/upload" className={`mt-2 ${PRIMARY_BUTTON}`}>Upload a CSV</Link>
        </div>
      ) : (
        <SplitPanel
          label="Past analyses"
          detailRef={detailRef}
          list={
            <>
              <ListHeader title="Uploads">
                <label className="flex items-center gap-2 text-sm text-content-muted">
                  Sort
                  <select
                    value={sortName}
                    onChange={(event) => {
                      setSortName(event.target.value)
                      setPage(1)
                    }}
                    className="rounded-sm border border-line bg-surface px-1.5 py-1 text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                  >
                    {Object.entries(SORTS).map(([name, { label }]) => (
                      <option key={name} value={name}>{label}</option>
                    ))}
                  </select>
                </label>
              </ListHeader>
              <ul key={`${currentPage}-${sortName}`} className="rise-list space-y-1">
                {pageItems.map((item) => (
                  <li key={item.analysis_id}>
                    <ListRow
                      title={getFilename(item)}
                      note={formatAnalysisDateTime(item.created_at)}
                      value={item.player_count}
                      selected={item.analysis_id === selected.analysis_id}
                      onClick={() => {
                        setSelectedId(item.analysis_id)
                        showDetail(detailRef)
                      }}
                    />
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-2">
                <p className="text-sm text-content-muted">
                  {startIdx + 1}-{startIdx + pageItems.length} of {sorted.length}
                </p>
                <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setPage} />
              </div>
            </>
          }
        >
          <AnalysisCard item={selected} onDelete={() => openDeleteDialog(selected)} />
        </SplitPanel>
      )}

      {deleteTarget && (
        <ConfirmDialog
          icon={<TrashIcon className="h-5 w-5" />}
          title="Delete this analysis?"
          description="This permanently removes the analysis and all its players."
          busy={deleteStatus === 'pending'}
          error={deleteStatus === 'error' ? deleteError : null}
          onCancel={closeDeleteDialog}
          onConfirm={confirmDelete}
        />
      )}

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </>
  )
}
