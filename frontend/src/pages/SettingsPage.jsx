import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import PageHeader from '../components/PageHeader.jsx'
import SplitPanel, { ListHeader, ListRow } from '../components/SplitPanel.jsx'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/buttons.js'
import { clearSettings, ROW_CHOICES, saveSettings, useSettings } from '../lib/settings.js'
import { showDetail } from '../lib/showDetail.js'
import { showToast } from '../lib/toast.js'
import { usePageTitle } from '../lib/usePageTitle.js'

function Setting({ title, note, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-line py-5 last:border-0">
      <div className="max-w-xl">
        <h3 className="font-semibold text-content">{title}</h3>
        <p className="mt-0.5 text-content-muted">{note}</p>
      </div>
      {children}
    </div>
  )
}

function Profile() {
  const settings = useSettings()
  const [name, setName] = useState(settings.name)

  if (!settings.signedIn) {
    return (
      <Setting title="You are not signed in" note="ARGUS works without an account. Sign in to see how a profile would look.">
        <Link to="/sign-in" className={PRIMARY_BUTTON}>Sign in</Link>
      </Setting>
    )
  }

  return (
    <>
      <form
        className="border-b border-line py-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          saveSettings({ name: name.trim() })
          showToast('Name saved.')
        }}
      >
        <label htmlFor="display-name" className="font-semibold text-content">Display name</label>
        <p className="mt-0.5 text-content-muted">Shown in the menu. It is kept in this browser only.</p>
        <div className="mt-3 flex max-w-lg gap-3">
          <input
            id="display-name"
            value={name}
            maxLength={40}
            required
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-2 text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
          />
          <button type="submit" className={PRIMARY_BUTTON}>Save</button>
        </div>
      </form>
      <Setting title="Sign out" note="This is a preview account, so there is nothing to lose.">
        <button
          type="button"
          className={SECONDARY_BUTTON}
          onClick={() => {
            saveSettings({ signedIn: false })
            showToast('Signed out.')
          }}
        >
          Sign out
        </button>
      </Setting>
    </>
  )
}

// One setting with a few fixed choices. options: [[value, label]]
function Choices({ label, name, options }) {
  const current = useSettings()[name]
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-md border border-line bg-surface p-1">
      {options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          aria-pressed={current === value}
          onClick={() => saveSettings({ [name]: value })}
          className={`rounded-sm px-4 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button ${
            current === value ? 'bg-bar-track text-content' : 'text-content-muted hover:text-content'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function Display() {
  const { animations } = useSettings()
  return (
    <>
      <Setting title="Theme" note="Same as device follows the light or dark mode of your computer or phone.">
        <Choices label="Theme" name="theme" options={[['dark', 'Dark'], ['light', 'Light'], ['system', 'Same as device']]} />
      </Setting>
      <Setting title="Text size" note="Large makes everything on the site a little bigger.">
        <Choices label="Text size" name="text" options={[['normal', 'Normal'], ['large', 'Large']]} />
      </Setting>
      <Setting
        title="Animations"
        note="Page changes, growing bars and other movement. They are always off if your device asks for less motion."
      >
        <button
          type="button"
          role="switch"
          aria-checked={animations}
          aria-label="Animations"
          onClick={() => saveSettings({ animations: !animations })}
          className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button focus-visible:ring-offset-2 focus-visible:ring-offset-base ${
            animations ? 'bg-primary-button' : 'bg-bar-track'
          }`}
        >
          <span
            className={`h-5 w-5 rounded-full transition-transform ${animations ? 'translate-x-5 bg-button-text' : 'bg-content-muted'}`}
          />
        </button>
      </Setting>
      <Setting title="Rows in a list" note="How many players or uploads each page of a list shows.">
        <Choices label="Rows in a list" name="rows" options={ROW_CHOICES.map((n) => [n, n])} />
      </Setting>
    </>
  )
}

function Data() {
  return (
    <>
      <Setting title="Uploads" note="Uploads are shared: everyone who opens this site sees the same History. You can delete them there.">
        <Link to="/history" className={SECONDARY_BUTTON}>Open History</Link>
      </Setting>
      <Setting title="Settings in this browser" note="Your display name and the choices on this page. Clearing them also signs you out.">
        <button
          type="button"
          className={SECONDARY_BUTTON}
          onClick={() => {
            clearSettings()
            showToast('Settings cleared.')
          }}
        >
          Clear settings
        </button>
      </Setting>
      <Setting title="Privacy" note="What is stored, where, and who can see it.">
        <Link to="/privacy" className={SECONDARY_BUTTON}>Read more</Link>
      </Setting>
    </>
  )
}

const TABS = [
  { id: 'display', title: 'Display', Content: Display },
  { id: 'profile', title: 'Profile', Content: Profile },
  { id: 'data', title: 'Your data', Content: Data },
]

export default function SettingsPage() {
  usePageTitle('Settings')
  const [searchParams, setSearchParams] = useSearchParams()
  const detailRef = useRef(null)
  const tab = TABS.find((t) => t.id === searchParams.get('tab')) ?? TABS[0]

  return (
    <>
      <PageHeader title="Settings">Changes apply at once and stay in this browser.</PageHeader>
      <SplitPanel
        label="Settings"
        detailRef={detailRef}
        list={
          <>
            <ListHeader title="Choose a section" />
            <ul className="space-y-1">
              {TABS.map(({ id, title }) => (
                <li key={id}>
                  <ListRow
                    title={title}
                    selected={id === tab.id}
                    onClick={() => {
                      setSearchParams({ tab: id }, { replace: true, state: { keepPlace: true } })
                      showDetail(detailRef)
                    }}
                  />
                </li>
              ))}
            </ul>
          </>
        }
      >
        <div className="md:min-h-96">
          <h2 className="text-2xl font-semibold text-content">{tab.title}</h2>
          <div key={tab.id} className="stat-in mt-2">
            <tab.Content />
          </div>
        </div>
      </SplitPanel>
    </>
  )
}
