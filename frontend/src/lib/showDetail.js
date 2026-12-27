// On phones the detail is below the list, so bring it into view after a pick.
export function showDetail(ref) {
  if (window.matchMedia('(min-width: 48rem)').matches) return
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ref.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' })
}
