export default function PageHeader({ title, children, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-4xl leading-tight font-bold wrap-anywhere text-content">{title}</h1>
        <div className="mt-1 max-w-3xl text-lg text-content-muted">{children}</div>
      </div>
      {actions}
    </div>
  )
}
