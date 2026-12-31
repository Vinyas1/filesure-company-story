import { FileJson, RotateCcw, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { freezeDatasetSource, MAX_DATASET_BYTES, MAX_DATASET_ROWS } from '../domain/report'
import type { CompanyReport } from '../domain/types'
import { SectionHeading } from './components'
import type { ImportRequest, ImportResult } from './importDataset'
import type { ReportDetails } from './reportDetails'

export type ActiveDataset = { report: CompanyReport; name: string; sample: boolean; details?: ReportDetails }
type Feedback = { state: 'loading' | 'error' | 'loaded' | 'reset'; text: string }

export function DatasetPlayground({ active, details, changeDataset, reset }: {
  active: ActiveDataset
  details: ReportDetails
  changeDataset: (dataset: ActiveDataset) => void
  reset: () => void
}) {
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const sequence = useRef(0)
  const currentWorker = useRef<Worker | null>(null)
  useEffect(() => () => currentWorker.current?.terminate(), [])
  const { report } = active
  function stopImport() {
    currentWorker.current?.terminate()
    currentWorker.current = null
  }

  function load(file: File) {
    stopImport()
    if (file.size > MAX_DATASET_BYTES) {
      setFeedback({ state: 'error', text: 'This file exceeds the 5 MiB size limit.' })
      return
    }
    setFeedback({ state: 'loading', text: `Reading ${file.name}…` })
    const failed = () => setFeedback({ state: 'error', text: 'The browser could not process this file. Try choosing it again.' })
    try {
      const worker = new Worker(new URL('./dataset.worker.ts', import.meta.url), { type: 'module' })
      currentWorker.current = worker
      worker.onmessage = ({ data }: MessageEvent<ImportResult>) => {
        if (currentWorker.current !== worker) return
        stopImport()
        if (!data.ok) {
          setFeedback({ state: 'error', text: data.message })
          return
        }
        // Structured cloning preserves record aliases but removes freeze flags.
        freezeDatasetSource(data.report.source)
        changeDataset({ report: data.report, details: data.details, name: file.name, sample: false })
        setFeedback({ state: 'loaded', text: `Loaded ${file.name}.` })
      }
      worker.onerror = worker.onmessageerror = () => {
        if (currentWorker.current !== worker) return
        stopImport()
        failed()
      }
      const request: ImportRequest = { file, datasetId: `local-${++sequence.current}` }
      worker.postMessage(request)
    } catch {
      stopImport()
      failed()
    }
  }

  const unsupported = details.extraFields.size || details.extraEnvelopeFields.length
  const hasInterpretedRows = report.records.some(({ validated }) => validated !== null)
  return (
    <section id="dataset" className="report-section" aria-labelledby="dataset-heading">
      <SectionHeading id="dataset-heading" title="Dataset playground">Load a fictional single-company filings dataset from your device.</SectionHeading>
      <div className="panel playground-panel">
        <div className="playground-active">
          <span className="icon-tile"><FileJson size={20} aria-hidden="true" /></span>
          <div><p className="field-label">Active dataset</p><strong className="dataset-name">{active.name}</strong>
            <p>{report.records.length.toLocaleString('en-IN')} source records · {active.sample ? 'Bundled fictional sample' : 'Local, unverified file'}</p>
          </div>
        </div>
        <p id="file-help">JSON only · Up to 5 MiB and {MAX_DATASET_ROWS.toLocaleString('en-IN')} rows. Files are processed in this browser and held in memory.</p>
        <div className="playground-actions">
          <label className="primary-link file-action">
            <Upload size={16} aria-hidden="true" /> Choose JSON file
            <input className="sr-only" type="file" accept=".json,application/json" aria-describedby="file-help"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) load(file)
              }} />
          </label>
          <button type="button" className="secondary-button" disabled={active.sample && feedback?.state !== 'loading' && feedback?.state !== 'error'}
            onClick={() => {
              stopImport()
              reset()
              setFeedback({ state: 'reset', text: 'Original sample restored.' })
            }}><RotateCcw size={15} aria-hidden="true" /> Reset to original sample</button>
        </div>
        <div className="import-feedback" role="status" aria-live="polite" aria-atomic="true">
          {feedback && <p className={feedback.state === 'error' ? 'import-error' : undefined}>{feedback.text}
            {feedback.state === 'error' && <> The active dataset is still <strong>{active.name}</strong>.</>}
          </p>}
          {report.status === 'empty' && <p><strong>Empty dataset.</strong> The file contains a company and an empty filings array.</p>}
          {report.status === 'partial' && <p><strong>Partial dataset.</strong>{' '}
            {hasInterpretedRows ? 'Usable rows and fields are shown.' : 'No filing rows could be interpreted. The original rows are available in Data Lens.'}{' '}
            Review invalid or unsupported entries in the <a href="#integrity">integrity centre</a>.</p>}
          {!!unsupported && <p><strong>Uninterpreted fields.</strong>{' '}
            {details.extraFields.size > 0 && <>Extra fields in {details.extraFields.size.toLocaleString('en-IN')} source rows are preserved in the <a href="#lens">Data Lens</a>. </>}
            {details.extraEnvelopeFields.length > 0 && <>Extra dataset fields remain in the original JSON. </>}
            These fields are displayed as source text and have no normalized values.</p>}
        </div>
      </div>
    </section>
  )
}
