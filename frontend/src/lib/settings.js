import { useSyncExternalStore } from 'react'

// Choices kept in this browser only. There are no real accounts: "signedIn" and
// "name" only show what a signed-in ARGUS would look like.
const KEY = 'argus-settings'
const DEFAULTS = { signedIn: false, name: 'Demo reviewer', theme: 'dark', text: 'normal', animations: true, rows: 10 }
export const THEMES = ['dark', 'light', 'system']
export const TEXT_SIZES = ['normal', 'large']
export const ROW_CHOICES = [10, 20, 50]

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) ?? {}
    return {
      signedIn: saved.signedIn === true,
      name: typeof saved.name === 'string' && saved.name.trim() ? saved.name.slice(0, 40) : DEFAULTS.name,
      theme: THEMES.includes(saved.theme) ? saved.theme : DEFAULTS.theme,
      text: TEXT_SIZES.includes(saved.text) ? saved.text : DEFAULTS.text,
      animations: saved.animations !== false,
      rows: ROW_CHOICES.includes(saved.rows) ? saved.rows : DEFAULTS.rows,
    }
  } catch {
    return DEFAULTS // storage is blocked or damaged
  }
}

const systemLight = window.matchMedia('(prefers-color-scheme: light)')

let settings = read()
const listeners = new Set()

function apply(next) {
  settings = next
  const { theme, text, animations } = settings
  const { dataset } = document.documentElement
  dataset.theme = theme === 'system' ? (systemLight.matches ? 'light' : 'dark') : theme
  dataset.text = text
  dataset.motion = animations ? 'on' : 'off'
  listeners.forEach((listener) => listener())
}
apply(settings)
// Follow the device when it changes between light and dark.
systemLight.addEventListener('change', () => apply(settings))

export function saveSettings(changes) {
  const next = { ...settings, ...changes }
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage is blocked: the choice still holds until the page is closed.
  }
  apply(next)
}

export function clearSettings() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was stored.
  }
  apply(DEFAULTS)
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSettings() {
  return useSyncExternalStore(subscribe, () => settings)
}

// True when the system or the user's setting asks for no movement.
export function isMotionOff() {
  return !settings.animations || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
