import { useState } from 'react'

import { CloudIcon } from './icons.jsx'

// Idle state. A real <label>
// wraps a hidden <input type="file">, so the control is keyboard
// accessible (Tab + Space/Enter opens the native file picker) without
// any custom key handling.
const CSV_HINTS = ['Needs a player_id column plus 11 behaviour feature columns.', 'Max 10 MB, 5,000 players.']

export default function DropZone({
  onFileSelected,
  accept = '.csv',
  title = 'or drop a player-stats CSV here',
  hints = CSV_HINTS,
}) {
  const [isDragging, setIsDragging] = useState(false)

  function handleInputChange(event) {
    const selected = event.target.files?.[0]
    // Reset so choosing the same filename again still fires onChange.
    event.target.value = ''
    if (selected) onFileSelected(selected)
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) onFileSelected(dropped)
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        setIsDragging(true)
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`flex flex-wrap items-center gap-x-6 gap-y-4 border bg-surface p-5 transition-colors sm:flex-nowrap ${
        isDragging ? 'border-primary-button' : 'border-dropzone-border'
      }`}
    >
      <label className="flex shrink-0 cursor-pointer items-center gap-3 bg-primary-button px-6 py-4 text-xl font-bold text-button-text transition-[filter] hover:brightness-110 focus-within:outline-none focus-within:ring-2 focus-within:ring-content">
        <CloudIcon className="h-6 w-6" />
        Choose a file
        <input type="file" accept={accept} className="sr-only" onChange={handleInputChange} />
      </label>
      <div className="text-content-muted">
        <p className="font-semibold text-content">{title}</p>
        {hints.map((hint) => (
          <p key={hint} className="text-sm">{hint}</p>
        ))}
      </div>
    </div>
  )
}
