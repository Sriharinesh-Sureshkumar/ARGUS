import { useSyncExternalStore } from 'react'

// One short message at a time, shown by components/Toast.jsx.
const SHOW_MS = 4000
let current = null
let timer
const listeners = new Set()

function set(next) {
  current = next
  listeners.forEach((listener) => listener())
}

export function showToast(text) {
  clearTimeout(timer)
  set({ text, id: Date.now() })
  timer = setTimeout(() => set(null), SHOW_MS)
}

export function useToast() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}
