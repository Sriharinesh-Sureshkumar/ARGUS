import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'

import Scene from '../components/Scene.jsx'
import { PRIMARY_BUTTON } from '../lib/buttons.js'
import { saveSettings, useSettings } from '../lib/settings.js'
import { showToast } from '../lib/toast.js'
import { usePageTitle } from '../lib/usePageTitle.js'

const LINK =
  'rounded-sm font-medium text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button'

const MODES = {
  signIn: { title: 'Sign in', button: 'Sign in' },
  signUp: { title: 'Create an account', button: 'Create account' },
  forgot: { title: 'Reset your password', button: 'Send reset link' },
}

// The fields are never read: they have no names and no state.
function Field({ label, type }) {
  return (
    <label className="block">
      <span className="text-content">{label}</span>
      <input
        type={type}
        autoComplete={type === 'password' ? 'new-password' : 'off'}
        className="mt-1.5 block w-full rounded-md border border-line bg-table-header px-3 py-2.5 text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
      />
    </label>
  )
}

// A look at the sign-in pages. There are no accounts on the server, so nothing
// typed here goes anywhere.
export default function SignInPage({ mode }) {
  const { title, button } = MODES[mode]
  usePageTitle(title)
  const { signedIn } = useSettings()
  const [sent, setSent] = useState(false)
  if (signedIn) return <Navigate to="/" replace />

  function handleSubmit(event) {
    event.preventDefault()
    if (mode === 'forgot') {
      setSent(true)
      return
    }
    saveSettings({ signedIn: true })
    showToast('Signed in to the preview account.')
  }

  return (
    <div className="mx-auto w-full max-w-md py-6">
      <Scene name="sign-in" center />
      <h1 className="text-4xl leading-tight font-bold text-content">{title}</h1>
      <p className="mt-4 rounded-md border border-line bg-surface p-4 text-content-muted">
        <strong className="font-semibold text-content">This is a preview.</strong> ARGUS has no real accounts yet, and works
        without one. Leave the fields empty: nothing you type is read, sent or saved.
      </p>
      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4 rounded-lg border border-line bg-surface p-5">
        {mode === 'signUp' && <Field label="Name" type="text" />}
        <Field label="Email" type="email" />
        {mode !== 'forgot' && <Field label="Password" type="password" />}
        <button type="submit" className={`w-full ${PRIMARY_BUTTON}`}>{button}</button>
        <p role="status" className={sent ? 'text-content-muted' : 'sr-only'}>
          {sent && 'A finished ARGUS would now email you a link. In this preview, nothing was sent.'}
        </p>
      </form>
      <div className="mt-5 flex flex-wrap justify-between gap-x-6 gap-y-2 text-content-muted">
        {mode === 'signIn' ? (
          <>
            <p>New here? <Link to="/sign-up" className={LINK}>Create an account</Link></p>
            <Link to="/forgot-password" className={LINK}>Forgot password?</Link>
          </>
        ) : (
          <p>Have an account? <Link to="/sign-in" className={LINK}>Sign in</Link></p>
        )}
      </div>
    </div>
  )
}
