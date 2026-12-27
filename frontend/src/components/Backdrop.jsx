import foundry from '../assets/foundry.webp'

// Decorative scene behind every page. On the Upload page it fills the
// screen; elsewhere it sits behind the title and fades into the page.
// The keys restart the light sweep when the page changes.
export default function Backdrop({ operator, full, pageKey }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 overflow-hidden ${full ? 'h-full' : 'backdrop-fade h-[26rem]'}`}
    >
      <img src={foundry} alt="" className="absolute inset-0 h-full w-full object-cover object-[70%_40%]" />
      {/* Darkens the scene behind text so it stays readable. */}
      <div className={`absolute inset-0 ${full ? 'scrim-full' : 'scrim-title'}`} />
      <div key={pageKey} className="light-sweep absolute inset-y-0 -left-1/2 w-1/2" />
      <div className="absolute inset-0 mx-auto max-w-7xl">
        <img
          key={operator}
          src={operator}
          alt=""
          className={
            full
              ? 'operator absolute top-24 right-1/2 h-96 max-w-none translate-x-1/2 lg:top-auto lg:right-4 lg:bottom-0 lg:h-[min(46rem,88%)] lg:translate-x-0'
              : 'operator absolute top-20 right-8 hidden h-[38rem] max-w-none md:block'
          }
        />
      </div>
      <div className="smoke absolute -inset-x-1/4 inset-y-0" />
    </div>
  )
}
