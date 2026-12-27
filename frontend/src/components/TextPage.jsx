import { usePageTitle } from '../lib/usePageTitle.js'
import PageHeader from './PageHeader.jsx'
import SplitPanel, { ListHeader, ListRow } from './SplitPanel.jsx'

// A page of text: contents on the left, all sections on the right.
// sections: [{ id, title, body }]
export default function TextPage({ title, intro, sections }) {
  usePageTitle(title)
  return (
    <>
      <PageHeader title={title}>{intro}</PageHeader>
      <SplitPanel
        label={title}
        list={
          <nav aria-label="On this page">
            <ListHeader title="On this page" />
            <ul className="space-y-1">
              {sections.map((s) => (
                <li key={s.id}>
                  <ListRow to={`#${s.id}`} title={s.title} />
                </li>
              ))}
            </ul>
          </nav>
        }
      >
        <div className="max-w-3xl divide-y divide-line">
          {sections.map((s) => (
            <section
              key={s.id}
              id={s.id}
              tabIndex={-1}
              aria-labelledby={`${s.id}-title`}
              className="scroll-mt-2 py-6 first:pt-0 last:pb-2 focus:outline-none"
            >
              <h2 id={`${s.id}-title`} className="text-2xl font-semibold text-content">{s.title}</h2>
              <div className="text-page mt-2 space-y-3 text-[1.05rem] leading-relaxed text-content-muted">{s.body}</div>
            </section>
          ))}
        </div>
      </SplitPanel>
    </>
  )
}
