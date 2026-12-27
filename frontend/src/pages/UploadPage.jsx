import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { uploadCsv } from '../api/analyze.js'
import { normalizeError } from '../api/client.js'
import { getDemoFile } from '../api/demoFile.js'
import ErrorPanel from '../components/ErrorPanel.jsx'
import ExamplePanel from '../components/home/ExamplePanel.jsx'
import SectionLinks from '../components/home/SectionLinks.jsx'
import DropZone from '../components/upload/DropZone.jsx'
import ProcessingSkeleton from '../components/upload/ProcessingSkeleton.jsx'
import UploadProgress from '../components/upload/UploadProgress.jsx'
import { MAX_ROWS, MAX_UPLOAD_BYTES } from '../config.js'
import { usePageTitle } from '../lib/usePageTitle.js'

// Client-side checks only -- same {code, message, fix} shape as the
// backend (backend/api/errors.py) so UploadError never has to special-
// case where an error came from. The server re-checks all of this
// (backend/api/routes/analyze.py); these just avoid sending an upload
// that's guaranteed to be rejected.
function validateFile(file) {
  if (!file.name.toLowerCase().endsWith('.csv')) {
    return {
      code: 'wrong_file_type',
      message: `'${file.name}' is not a .csv file.`,
      fix: 'Choose a .csv file with a player_id column plus the 11 feature columns.',
    }
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    const limitMb = MAX_UPLOAD_BYTES / (1024 * 1024)
    const fileMb = (file.size / (1024 * 1024)).toFixed(1)
    return {
      code: 'file_too_large',
      message: `'${file.name}' is ${fileMb} MB, larger than the ${limitMb} MB upload limit.`,
      fix: `Split the file into smaller CSVs of at most ${MAX_ROWS} players each and upload them separately.`,
    }
  }

  if (file.size === 0) {
    return {
      code: 'no_rows',
      message: 'The file is empty.',
      fix: 'Add a header row plus at least one row of player data, then upload again.',
    }
  }

  return null
}

export default function UploadPage() {
  usePageTitle('Upload')

  const [status, setStatus] = useState('idle') // "idle" | "uploading" | "processing" | "error"
  const [file, setFile] = useState(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState(null)
  const navigate = useNavigate()

  // Not state: an in-flight controller belongs to the request, not to a
  // render. Aborted on unmount so a StrictMode double-mount or an early
  // navigation away never lets a stale response set state.
  const abortControllerRef = useRef(null)

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  function handleFileSelected(selectedFile) {
    const validationError = validateFile(selectedFile)
    if (validationError) {
      // idle -> error: nothing was sent.
      setFile(selectedFile)
      setError(validationError)
      setStatus('error')
      return
    }

    setFile(selectedFile)
    setProgress(0)
    setError(null)
    setStatus('uploading')

    const controller = new AbortController()
    abortControllerRef.current = controller

    uploadCsv(selectedFile, {
      signal: controller.signal,
      onUploadProgress: (percent) => {
        setProgress(percent)
        if (percent >= 100) {
          // uploading -> processing: bytes fully sent, response pending.
          setStatus('processing')
        }
      },
    })
      .then((data) => {
        // processing -> navigate away on 200.
        navigate(`/results/${data.analysis_id}`)
      })
      .catch(async (err) => {
        const normalized = await normalizeError(err)
        if (normalized === null) return // deliberate abort -- ignore
        setError(normalized)
        setStatus('error')
      })
  }

  async function handleDemo() {
    try {
      handleFileSelected(await getDemoFile())
    } catch (err) {
      setError(await normalizeError(err))
      setStatus('error')
    }
  }

  function handleRetry() {
    // error -> idle.
    setFile(null)
    setProgress(0)
    setError(null)
    setStatus('idle')
  }

  return (
    <>
      <div className="grid items-center gap-10 xl:min-h-[36rem] xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] xl:gap-14">
        <section>
          <h1 className="text-5xl leading-[1.05] font-bold text-balance text-content sm:text-6xl">Find who to watch first</h1>
          <p className="mt-5 max-w-lg text-xl text-content-muted">
            ARGUS ranks unusual aim so a person knows what to review. It is a review list, not a verdict.
          </p>

          <div className="mt-8" aria-live="polite">
            {status === 'idle' && (
              <>
                <DropZone onFileSelected={handleFileSelected}>
                  <Link
                    to="/aim-check"
                    className="mt-3 flex items-center justify-center rounded-md border border-line bg-surface px-6 py-3 text-lg font-semibold text-content transition-colors hover:bg-row-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button"
                  >
                    Check a CS2 match
                  </Link>
                </DropZone>
                <p className="mt-3 text-sm text-content-muted">
                  No file?{' '}
                  <button type="button" onClick={handleDemo} className="rounded-sm font-medium text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button">
                    Try the demo file
                  </button>
                  {'. '}
                  Other visitors can see uploads: <Link to="/privacy" className="rounded-sm text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-button">Privacy</Link>
                </p>
              </>
            )}
            {status === 'uploading' && <UploadProgress fileName={file.name} progress={progress} />}
            {status === 'processing' && <ProcessingSkeleton />}
            {status === 'error' && <ErrorPanel error={error} onRetry={handleRetry} />}
          </div>
        </section>
        <ExamplePanel />
      </div>
      <div className="mt-12">
        <SectionLinks />
      </div>
    </>
  )
}
