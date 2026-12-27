import { useSyncExternalStore } from 'react'

// Choices kept in this browser only. There are no real accounts: "signedIn" and
// "name" only show what a signed-in ARGUS would look like.
const KEY = 'argus-settings'
const DEFAULTS = { signedIn: false, name: 'Demo reviewer', animations: true, rows: 10 }
export const ROW_CHOICES = [10, 20, 50]

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) ?? {}
    return {
      signedIn: saved.signedIn === true,
      name: typeof saved.name === 'string' && saved.name.trim() ? saved.name.slice(0, 40) : DEFAULTS.name,
      animations: saved.animations !== false,
      rows: ROW_CHOICES.includes(saved.rows) ? saved.rows : DEFAULTS.rows,
    }
  } catch {
    return DEFAULTS // storage is blocked or damaged
  }
}

let settings = read()
const listeners = new Set()

function apply(next) {
  settings = next
  document.documentElement.dataset.motion = settings.animations ? 'on' : 'off'
  listeners.forEach((listener) => listener())
}
apply(settings)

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
