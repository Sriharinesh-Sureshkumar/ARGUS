import diver from '../../assets/lineup/diver.webp'
import medic from '../../assets/lineup/medic.webp'
import radio from '../../assets/lineup/radio.webp'
import scout from '../../assets/lineup/scout.webp'

// Decoration: four made-up characters behind the top edge of the upload box.
// They stand for nobody, so they are never shown beside a player or a score.
export default function Lineup() {
  return (
    <div
      aria-hidden="true"
      className="lineup mt-16 flex h-52 items-end justify-center gap-1 overflow-hidden px-2 sm:h-80 sm:gap-10 lg:h-96 lg:gap-16"
    >
      {[scout, diver, medic, radio].map((src) => (
        <img key={src} src={src} alt="" loading="lazy" className="h-full min-w-0 object-contain object-bottom" />
      ))}
    </div>
  )
}
