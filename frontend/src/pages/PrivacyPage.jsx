import { Link } from 'react-router-dom'

import TextPage from '../components/TextPage.jsx'

const SECTIONS = [
  {
    id: 'shared',
    title: 'Uploads are shared',
    body: (
      <p>
        <strong>Everyone who opens this site sees the same History.</strong> Any visitor can open or delete any upload. Do not
        upload real names or anything private; use made-up player IDs.
      </p>
    ),
  },
  {
    id: 'stored',
    title: 'What the server stores',
    body: (
      <ul>
        <li>For a CSV: the file name, the time, the player IDs, their measurements and their results.</li>
        <li>For an Aim check file: nothing. It is checked and then forgotten.</li>
        <li>For the preview sign-in: nothing. Those forms are never sent.</li>
      </ul>
    ),
  },
  {
    id: 'long',
    title: 'How long it is kept',
    body: (
      <p>
        Until someone deletes it in <Link to="/history">History</Link>, or until the server sleeps or restarts, which clears
        everything. The server sleeps after 15 minutes without visitors.
      </p>
    ),
  },
  {
    id: 'browser',
    title: 'What stays in your browser',
    body: (
      <p>
        Your choices in <Link to="/settings">Settings</Link>, including the display name. They are never sent to the server. ARGUS
        sets no cookies and has no ads or visitor tracking.
      </p>
    ),
  },
  {
    id: 'hosts',
    title: 'The companies that host it',
    body: (
      <p>
        The pages are hosted by Vercel and the server by Render. Like most hosts, they may keep technical logs, such as your IP
        address and the time of a visit, under their own privacy rules.
      </p>
    ),
  },
]

export default function PrivacyPage() {
  return <TextPage title="Privacy" intro="What ARGUS stores, for how long, and who can see it." sections={SECTIONS} />
}
