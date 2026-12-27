import { useToast } from '../lib/toast.js'

export default function Toast() {
  const toast = useToast()
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-40 flex justify-center">
      {toast && (
        <p key={toast.id} className="stat-in rounded-md border border-line bg-tooltip-bg px-4 py-2.5 text-content shadow-lg">
          {toast.text}
        </p>
      )}
    </div>
  )
}
