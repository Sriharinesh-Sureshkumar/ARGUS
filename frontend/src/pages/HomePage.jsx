import { Link } from 'react-router-dom'

import ExamplePanel from '../components/home/ExamplePanel.jsx'
import Lineup from '../components/home/Lineup.jsx'
import SectionLinks from '../components/home/SectionLinks.jsx'
import Scene from '../components/Scene.jsx'
import UploadBox from '../components/upload/UploadBox.jsx'
import { usePageTitle } from '../lib/usePageTitle.js'

const BIG_BUTTON =
  'flex flex-1 items-center justify-center rounded-md px-6 py-3 text-lg font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content focus-visible:ring-offset-2 focus-visible:ring-offset-base'
const LINK =
  'rounded-sm text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button'

const STEPS = [
  { title: 'Upload aim statistics', text: 'One row per player, with 11 measurements of how they aim and fire.' },
  { title: 'See who stands out', text: 'ARGUS ranks the players and shows what raised or lowered each score.' },
  { title: 'Watch the recordings', text: 'Start at the top of the list. What you see decides, not the score.' },
]

export default function HomePage() {
  usePageTitle('')

  return (
    <>
      <Scene name="home" />
      <div className="grid items-center gap-10 xl:min-h-[36rem] xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] xl:gap-14">
        <section>
          <h1 className="text-5xl leading-[1.05] font-bold text-balance text-content sm:text-6xl">Find who to watch first</h1>
          <p className="mt-5 max-w-lg text-xl text-content-muted">
            ARGUS ranks unusual aim so a person knows what to review. It is a review list, not a verdict.
          </p>
          <div className="mt-8 flex max-w-xl flex-wrap gap-3">
            <Link to="#upload" className={`${BIG_BUTTON} bg-primary-button text-button-text hover:bg-bar-fill`}>
              Upload players
            </Link>
            <Link to="/aim-check" className={`${BIG_BUTTON} border border-line bg-surface text-content hover:bg-row-highlight`}>
              Check a CS2 match
            </Link>
          </div>
        </section>
        <ExamplePanel />
      </div>

      <section aria-labelledby="how-title" className="mt-20">
        <h2 id="how-title" className="text-3xl font-bold text-content">How it works</h2>
        <ol className="mt-6 grid gap-x-10 gap-y-8 md:grid-cols-3">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="border-t border-line pt-5">
              <h3 className="flex gap-3 text-xl font-semibold text-content">
                <span className="font-mono text-content-muted">{i + 1}</span>
                {title}
              </h3>
              <p className="mt-2 text-lg text-content-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <Lineup />
      <section
        id="upload"
        tabIndex={-1}
        aria-labelledby="upload-title"
        className="grid scroll-mt-6 grid-cols-[minmax(0,1fr)] items-center gap-x-14 gap-y-8 rounded-lg border border-line bg-table-header p-5 focus:outline-none sm:p-10 lg:grid-cols-2"
      >
        <div>
          <h2 id="upload-title" className="text-3xl font-bold text-content">Upload your players</h2>
          <p className="mt-3 max-w-lg text-lg text-content-muted">
            Choose a CSV file and the ranked list opens when it is ready. No file yet? The demo file has 124 players.
          </p>
          <p className="mt-3 text-content-muted">
            <Link to="/upload" className={LINK}>See what the file needs</Link>
          </p>
          <p className="mt-6 text-sm text-content-muted">The characters are artwork made with AI, not real players.</p>
        </div>
        <UploadBox />
      </section>

      <section aria-labelledby="more-title" className="mt-20">
        <h2 id="more-title" className="mb-6 text-3xl font-bold text-content">More to explore</h2>
        <SectionLinks />
      </section>
    </>
  )
}
