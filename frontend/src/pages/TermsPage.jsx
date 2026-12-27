import { Link } from 'react-router-dom'

import TextPage from '../components/TextPage.jsx'

const SECTIONS = [
  {
    id: 'fair',
    title: 'Use the results fairly',
    body: (
      <ul>
        <li>Treat the list as a place to start looking, never as proof.</li>
        <li>Do not ban, report or publicly accuse anyone because of a score.</li>
        <li>Watch the recording and let a person decide.</li>
      </ul>
    ),
  },
  {
    id: 'uploads',
    title: 'What you may upload',
    body: (
      <ul>
        <li>Only data you are allowed to use and share.</li>
        <li>No real names or private details: other visitors can see uploads. See <Link to="/privacy">Privacy</Link>.</li>
        <li>Nothing meant to break the site or slow it down for others.</li>
      </ul>
    ),
  },
  {
    id: 'promise',
    title: 'What we do not promise',
    body: (
      <p>
        ARGUS is a free student project. Results can be wrong, uploads can disappear, and the site can be slow, change or go
        offline at any time.
      </p>
    ),
  },
]

export default function TermsPage() {
  return <TextPage title="Terms of use" intro="Plain rules for using this site." sections={SECTIONS} />
}
