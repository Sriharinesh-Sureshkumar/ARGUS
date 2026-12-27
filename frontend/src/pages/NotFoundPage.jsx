import { Link, useLocation } from 'react-router-dom'

import PageHeader from '../components/PageHeader.jsx'
import { PRIMARY_BUTTON } from '../lib/buttons.js'
import { usePageTitle } from '../lib/usePageTitle.js'

// Shown for any URL that matches no other route (the "*" route in App.jsx).
export default function NotFoundPage() {
  const { pathname } = useLocation()
  usePageTitle('Not found')

  return (
    <>
      <PageHeader title="Page not found">
        Nothing lives at <span className="font-mono text-content">{pathname}</span>.
      </PageHeader>
      <Link to="/" className={`inline-block ${PRIMARY_BUTTON}`}>Back to Upload</Link>
    </>
  )
}
