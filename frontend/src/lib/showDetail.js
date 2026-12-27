import { isMotionOff } from './settings.js'

// On phones the detail is below the list, so bring it into view after a pick.
export function showDetail(ref) {
  if (window.matchMedia('(min-width: 48rem)').matches) return
  const still = isMotionOff()
  ref.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' })
}
