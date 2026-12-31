import { useEffect, useRef, useState } from 'react'
import { FileText, X } from 'lucide-react'
import type { CompanyReport } from '../domain/types'
import { sourceLabel } from './components'
import { pageOf, Pagination } from './Pagination'
import type { InspectSource } from './presentation'
import { InterpretedRecord, RecordDecisions, SourceJson } from './RecordEvidence'
import type { ReportDetails } from './reportDetails'

export function EvidenceInspector({ report, details, selection, inspect, close, onClosed }: {
  report: CompanyReport
  details: ReportDetails
  selection: number | 'dataset' | null
  inspect: InspectSource
  close: () => void
  onClosed: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const [pickerPage, setPickerPage] = useState<{ selection: typeof selection; page: number }>()
  const open = selection !== null
  useEffect(() => {
    const element = dialog.current
    if (open && element && !element.open) element.showModal()
    if (!open && element?.open) element.close()
  }, [open])

  useEffect(() => {
    if (body.current) body.current.scrollTop = 0
    if (dialog.current?.open && !dialog.current.contains(document.activeElement)) closeButton.current?.focus()
  }, [selection])

  const record = typeof selection === 'number' ? report.records[selection] : undefined
  const pageSize = 30
  const picker = pageOf(report.records, pickerPage?.selection === selection
    ? pickerPage.page : Math.floor((record?.source.index ?? 0) / pageSize), pageSize)
  return (
    <dialog ref={dialog} className="evidence-drawer" aria-labelledby="evidence-title" onClose={onClosed}
      onClick={(event) => { if (event.target === event.currentTarget) close() }}>
      <div className="drawer-content">
        <header className="drawer-header">
          <div>
            <p className="eyebrow"><FileText size={15} aria-hidden="true" />Source evidence</p>
            <h2 id="evidence-title">{record?.source.filingId ?? (record ? 'Filing record' : 'Original dataset text')}</h2>
          </div>
          <button type="button" ref={closeButton} className="icon-button" onClick={close} aria-label="Close evidence inspector" autoFocus>
            <X size={21} aria-hidden="true" />
          </button>
        </header>
        <div ref={body} className="drawer-body">
          {open && report.records.length > 0 && <div className="drawer-picker">
            <label htmlFor="evidence-source-row">Source record</label>
            <select id="evidence-source-row" value={record?.source.index ?? 'dataset'}
              onChange={(event) => {
                const next = report.records[Number(event.target.value)]
                if (next) inspect(next.source)
              }}>
              <option value="dataset" disabled>Original dataset text</option>
              {record && !picker.items.includes(record) && <option value={record.source.index}>{sourceLabel(record.source)}</option>}
              {picker.items.map(({ source }) => <option key={source.pointer} value={source.index}>{sourceLabel(source)}</option>)}
            </select>
            <Pagination name="inspector source" {...picker} onPage={(page) => setPickerPage({ selection, page })} />
          </div>}
          {record ? <div key={record.source.pointer}>
            <InterpretedRecord record={record} />
            <RecordDecisions record={record} details={details} inspect={inspect} />
            <section className="drawer-section">
              <h3>Original filing record</h3>
              <SourceJson text={details.rawRows[record.source.index] ?? ''} label="Original filing record JSON" />
            </section>
            <details className="raw-dataset">
              <summary>Original dataset text</summary>
              <SourceJson text={report.source.text} label="Original dataset JSON" />
            </details>
          </div> : open && <SourceJson text={report.source.text} label="Original dataset JSON" />}
        </div>
      </div>
    </dialog>
  )
}
