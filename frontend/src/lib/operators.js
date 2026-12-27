import diver from '../assets/operators/diver.webp'
import medic from '../assets/operators/medic.webp'
import radio from '../assets/operators/radio.webp'
import scout from '../assets/operators/scout.webp'

// The original ARGUS operators, one per section of the site. These imports
// are only file addresses: a picture is fetched when a page shows it.
// They are decoration. Never choose one by score or play style.
export function getOperator(pathname) {
  if (pathname === '/') return diver
  if (pathname === '/clusters') return scout
  if (pathname === '/aim-check') return medic
  return radio
}
