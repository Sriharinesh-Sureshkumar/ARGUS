import { useState } from 'react'

import { CloudIcon } from './icons.jsx'

// Idle state. A real <label>
// wraps a hidden <input type="file">, so the control is keyboard
// accessible (Tab + Space/Enter opens the native file picker) without
// any custom key handling.
const CSV_HINTS = [
  'Or drop the file here. It needs a player_id column plus 11 behaviour feature columns.',
  'Max 10 MB, 5,000 players.',
]

export default function DropZone({
  onFileSelected,
  accept = '.csv',
  buttonLabel = 'Choose a CSV file',
  hints = CSV_HINTS,
  children,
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
      className={`max-w-xl rounded-lg outline-2 outline-offset-8 outline-dashed ${
        isDragging ? 'outline-content' : 'outline-transparent'
      }`}
    >
      <label className="flex cursor-pointer items-center justify-center gap-3 rounded-md bg-primary-button px-6 py-3 text-lg font-semibold text-button-text transition-colors hover:bg-bar-fill focus-within:outline-none focus-within:ring-2 focus-within:ring-content focus-within:ring-offset-2 focus-within:ring-offset-base">
        <CloudIcon className="h-5 w-5" />
        {buttonLabel}
        <input type="file" accept={accept} className="sr-only" onChange={handleInputChange} />
      </label>
      {children}
      <div className="mt-4 text-sm text-content-muted">
        {hints.map((hint) => (
          <p key={hint}>{hint}</p>
        ))}
      </div>
    </div>
  )
}
