import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { getAnalysis, listHistory } from '../api/history.js'
import { PAGES } from '../lib/links.js'
import { useLoad } from '../lib/useLoad.js'
import { SearchIcon } from './icons.jsx'

const MAX_PER_GROUP = 5

// The newest upload's players are searchable; older uploads only by file name.
async function loadData(signal) {
  const uploads = await listHistory({ signal })
  const latest = uploads.length > 0 ? await getAnalysis(uploads[0].analysis_id, { signal }) : null
  return { uploads, latest }
}

function findItems(query, data) {
  const text = query.trim().toLowerCase()
  const has = (value) => value.toLowerCase().includes(text)
  const pages = PAGES.filter((p) => has(p.title) || (text && has(p.note)))
  if (!text) return pages.slice(0, 6).map((p) => ({ ...p, group: 'Pages' }))

  const players = (data?.latest?.players ?? [])
    .filter((p) => has(p.player_id))
    // An exact ID first, then by rank.
    .toSorted((a, b) => (b.player_id.toLowerCase() === text) - (a.player_id.toLowerCase() === text))
    .map((p) => ({
      group: 'Players in the newest upload',
      title: p.player_id,
      note: `Rank ${p.rank}, ${p.archetype_name}`,
      to: `/results/${data.latest.analysis_id}/player/${encodeURIComponent(p.player_id)}`,
    }))
  const uploads = (data?.uploads ?? [])
    .map((u) => ({
      group: 'Uploads',
      title: u.csv_filename || `Analysis #${u.analysis_id}`,
      note: `${u.player_count} players`,
      to: `/results/${u.analysis_id}`,
    }))
    .filter((u) => has(u.title))
  return [
    ...players.slice(0, MAX_PER_GROUP),
    ...uploads.slice(0, MAX_PER_GROUP),
    ...pages.slice(0, MAX_PER_GROUP).map((p) => ({ ...p, group: 'Pages' })),
  ]
}

// Mounted while open. The native dialog keeps focus inside and closes on Escape.
export default function SearchDialog({ onClose }) {
  const dialogRef = useRef(null)
  const listId = useId()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const { status, data } = useLoad('search', loadData)
  const items = findItems(query, data)
  const active = Math.min(index, items.length - 1)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function open(item) {
    onClose()
    navigate(item.to)
  }

  function handleKeyDown(event) {
    if (items.length === 0) return
    if (event.key === 'ArrowDown') setIndex((active + 1) % items.length)
    else if (event.key === 'ArrowUp') setIndex((active - 1 + items.length) % items.length)
    else if (event.key === 'Enter') open(items[active])
    else return
    event.preventDefault()
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="search-dialog mx-auto mt-[12vh] w-[min(40rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-content shadow-lg backdrop:bg-base/70"
    >
      <div className="p-3">
        <label className="flex items-center gap-3 border-b border-line px-2 pb-3">
          <SearchIcon className="h-5 w-5 shrink-0 text-content-muted" />
          <span className="sr-only">Search players, uploads and pages</span>
          <input
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={items.length > 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search players, uploads and pages"
            className="w-full bg-transparent py-1 text-lg text-content placeholder:text-content-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm px-1.5 text-sm text-content-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
          >
            Close
          </button>
        </label>
        <ul id={listId} role="listbox" aria-label="Search results" className="mt-2 max-h-[50vh] overflow-y-auto">
          {items.map((item, i) => (
            <li key={`${item.group}-${item.to}`} role="presentation">
              {item.group !== items[i - 1]?.group && (
                <p role="presentation" className="px-3 pt-3 pb-1 text-sm text-content-muted">{item.group}</p>
              )}
              <div
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onClick={() => open(item)}
                onPointerMove={() => setIndex(i)}
                className={`flex cursor-pointer items-baseline justify-between gap-4 rounded-md px-3 py-2 ${
                  i === active ? 'bg-bar-track' : ''
                }`}
              >
                <span className="truncate">{item.title}</span>
                <span className="shrink-0 text-sm text-content-muted">{item.note}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className="px-3 pt-2 pb-1 text-sm text-content-muted" aria-live="polite">
          {items.length === 0 && status !== 'loading' && <>Nothing matches &quot;{query.trim()}&quot;. </>}
          {status === 'loading' && 'Loading players and uploads...'}
          {status === 'error' && 'The server is not responding, so only pages can be searched.'}
        </p>
      </div>
    </dialog>
  )
}
