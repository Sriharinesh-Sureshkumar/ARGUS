import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

const ITEM =
  'block w-full rounded-md px-3 py-2 text-left text-content transition-colors hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button'

// A button that opens a small panel of links. It closes on Escape, on a click
// outside, and after a choice. children is a function that receives close().
export default function Menu({ label, icon, className = '', children }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    function onKeyDown(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onBlur={(event) => {
        // Tabbing past the last link closes it.
        if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-sm font-semibold text-content transition-colors hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
      >
        {icon}
      </button>
      {open && (
        <div className="menu-in absolute top-full right-0 z-30 mt-2 w-60 rounded-lg border border-line bg-surface p-1.5 shadow-lg">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function MenuItem({ to, ...props }) {
  return to ? <Link to={to} className={ITEM} {...props} /> : <button type="button" className={ITEM} {...props} />
}
