import { SCENES } from '../lib/scenes.js'

// A wide picture behind the top of a page, from edge to edge. Shows nothing
// until a file with this name is in src/assets/scenes. A layer in the page
// colour keeps the text readable on any picture (.scene-shade in index.css).
export default function Scene({ name, center = false, short = false }) {
  const src = SCENES[name]
  if (!src) return null
  return (
    <div
      aria-hidden="true"
      className={`scene pointer-events-none absolute max-h-full top-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden ${
        short ? 'h-[26rem]' : 'h-[48rem]'
      }`}
    >
      <img src={src} alt="" className="scene-drift h-full w-full object-cover" />
      <div className={`scene-shade absolute inset-0 ${center ? 'scene-shade-center' : ''}`} />
    </div>
  )
}
