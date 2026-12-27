import { Link } from 'react-router-dom'

// The frame used on every page: a list on the left, the chosen item on the
// right. On phones the list sits on top, or below with listLast.
export default function SplitPanel({ label, narrow = false, listLast = false, list, children, detailRef }) {
  return (
    <section
      aria-label={label}
      className={`grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg border border-line bg-surface ${
        narrow ? 'md:grid-cols-[12rem_minmax(0,1fr)]' : 'md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]'
      }`}
    >
      <div
        className={`border-line p-3 md:border-r ${listLast ? 'order-last border-t md:order-none md:border-t-0' : 'border-b md:border-b-0'}`}
      >
        {list}
      </div>
      <div ref={detailRef} className="scroll-mt-4 bg-table-header p-5">
        {children}
      </div>
    </section>
  )
}

export function ListHeader({ title, children }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3 px-2 pb-2">
      <h2 className="text-sm text-content-muted">{title}</h2>
      {children}
    </div>
  )
}

export const LIST_BUTTON =
  'rounded-sm px-1.5 py-0.5 text-sm text-content hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button'

// One line of a list: a link when "to" is given, otherwise a button.
export function ListRow({ lead, title, note, value, selected = false, to, children, ...props }) {
  const className = `relative flex w-full items-center gap-3 overflow-hidden rounded-md px-2 py-2 text-left font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-button disabled:pointer-events-none ${
    selected ? 'bg-bar-track text-content' : 'text-content-muted hover:bg-row-highlight hover:text-content'
  }`
  const content = (
    <>
      {lead != null && <span className="min-w-5 shrink-0 text-content-muted">{lead}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {note && <span className="block truncate text-sm text-content-muted">{note}</span>}
      </span>
      {value != null && <span className="shrink-0">{value}</span>}
      {children}
    </>
  )
  if (to) return <Link to={to} className={className}>{content}</Link>
  return (
    <button type="button" aria-pressed={selected} className={className} {...props}>
      {content}
    </button>
  )
}
