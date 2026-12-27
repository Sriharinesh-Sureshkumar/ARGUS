import { Link } from 'react-router-dom'

import CsvColumns from '../components/CsvColumns.jsx'
import TextPage from '../components/TextPage.jsx'
import { ISSUES_URL, REPO_URL } from '../lib/links.js'

const SECTIONS = [
  {
    id: 'start',
    title: 'Getting started',
    body: (
      <ol>
        <li>Open <Link to="/upload">Upload</Link> and choose a CSV file, or press &quot;Try the demo file&quot;.</li>
        <li>Pick a player in the list to see how they aim and why they rank there.</li>
        <li>Use the reasons to decide whose recordings to watch.</li>
      </ol>
    ),
  },
  {
    id: 'csv',
    title: 'CSV format',
    body: (
      <>
        <p>
          One row per player, up to 5,000 players and 10 MB. The file needs these 12 columns.{' '}
          <a href="/demo_players.csv" download>Download the demo file</a> to see one.
        </p>
        <CsvColumns />
      </>
    ),
  },
  {
    id: 'score',
    title: 'What the score means',
    body: (
      <>
        <p>
          The suspicion score goes from 0 to 1. A higher score means the player&apos;s aim looks less like the legit players the
          models learned from. It is <strong>not</strong> the chance that someone cheats.
        </p>
        <p>Good players can score high, and careful cheaters can score low. Always watch the recording before you decide anything.</p>
      </>
    ),
  },
  {
    id: 'aim',
    title: 'Checking a CS2 match',
    body: (
      <p>
        <Link to="/aim-check">Aim check</Link> looks at single rifle fights. It needs a <span className="font-mono">.npz</span>{' '}
        file, made from a CS2 recording on your own computer.{' '}
        <a href={`${REPO_URL}#check-your-own-match`} target="_blank" rel="noreferrer">How to convert a recording</a>. A player
        needs at least 5 rifle fights to be checked.
      </p>
    ),
  },
  {
    id: 'slow',
    title: 'The site is slow or does not respond',
    body: (
      <p>
        The server sleeps after 15 minutes without visitors. Waking it takes about 3 to 4 minutes, and a notice shows at the top
        while it does. The first look at a player can also take several seconds.
      </p>
    ),
  },
  {
    id: 'gone',
    title: 'My upload is gone',
    body: (
      <p>
        History is cleared whenever the server sleeps or restarts, and any visitor can delete an upload. Use &quot;Download
        list&quot; on the results page to keep a copy.
      </p>
    ),
  },
  {
    id: 'problem',
    title: 'Something else is wrong',
    body: (
      <p>
        <a href={ISSUES_URL} target="_blank" rel="noreferrer">Report it on GitHub</a>. Say which page you were on and what the
        message said. Reports are public, so leave out private details.
      </p>
    ),
  },
]

export default function HelpPage() {
  return <TextPage title="Help" intro="Short answers to common questions." sections={SECTIONS} />
}
