import { Link } from 'react-router-dom'

import TextPage from '../components/TextPage.jsx'
import { REPO_URL } from '../lib/links.js'

const SECTIONS = [
  {
    id: 'what',
    title: 'What it does',
    body: (
      <p>
        ARGUS stands for Anomaly Recognition and Game Behaviour Understanding System. It takes aim statistics for a group of
        Counter-Strike players and puts the most unusual ones first, with the reasons. It is for someone who has many players to
        review and needs to know where to start.
      </p>
    ),
  },
  {
    id: 'how',
    title: 'How it works',
    body: (
      <ol>
        <li>Each player is described by 11 measurements of how they aim and fire.</li>
        <li>Two models that learned from legit players, an Isolation Forest and an autoencoder, say how unusual that is.</li>
        <li>Their results are blended into one score from 0 to 1, and the players are ranked.</li>
        <li>For each player, ARGUS works out which measurements raised or lowered the score the most.</li>
      </ol>
    ),
  },
  {
    id: 'limits',
    title: 'What it cannot do',
    body: (
      <ul>
        <li><strong>It does not prove cheating.</strong> In testing, about 4 out of every 5 players it flagged were not labelled as cheaters.</li>
        <li>It learned from CS:GO-era data. The main score has not been tested on CS2.</li>
        <li>It only sees aim and firing. It cannot see wallhacks, movement or teamwork.</li>
        <li>It never bans or punishes anyone. A person decides.</li>
      </ul>
    ),
  },
  {
    id: 'credits',
    title: 'Who made it',
    body: (
      <>
        <p>
          ARGUS is a student project by Sriharinesh Sureshkumar. The{' '}
          <a href={REPO_URL} target="_blank" rel="noreferrer">source code and full test results</a> are on GitHub.
        </p>
        <p>
          The Aim check example comes from the <a href="https://arxiv.org/abs/2508.06348" target="_blank" rel="noreferrer">CS2CD dataset</a>{' '}
          (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, converted). ARGUS
          is not affiliated with Valve.
        </p>
        <p>Questions? See <Link to="/help">Help</Link>.</p>
      </>
    ),
  },
]

export default function AboutPage() {
  return <TextPage title="About ARGUS" intro="A student project that helps people decide which players to review first." sections={SECTIONS} />
}
