import { ArrowUpRight, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { CompanyReport } from '../domain/types'
import { SectionHeading, sourceLabel } from './components'
import { pageOf, Pagination } from './Pagination'
import type { InspectSource } from './presentation'
import { InterpretedRecord, RecordDecisions, SourceJson } from './RecordEvidence'
import { filterSourceRows, sourceForm, type ReportDetails } from './reportDetails'

export function DataLens({ report, details, inspect }: { report: CompanyReport; details: ReportDetails; inspect: InspectSource }) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const matches = useMemo(() => filterSourceRows(report.records, query), [report.records, query])
  const visible = pageOf(matches, page, 8)
  const record = visible.items.find(({ source }) => source.index === selected) ?? visible.items[0]
  return (
    <section id="lens" className="report-section" aria-labelledby="lens-heading">
      <SectionHeading id="lens-heading" title="Data Lens">Compare original filing rows with the values and decisions used in the report.</SectionHeading>
      <div className="panel lens-panel">
        <div className="lens-index">
          <label htmlFor="source-search" className="field-label">Search by filing ID or type</label>
          <div className="search-box"><Search size={16} aria-hidden="true" />
            <input id="source-search" type="search" value={query} placeholder="e.g. Accounts"
              onChange={(event) => { setQuery(event.target.value); setPage(0); setSelected(null) }} />
          </div>
          <p className="lens-count" role="status">{matches.length.toLocaleString('en-IN')} of {report.records.length.toLocaleString('en-IN')} source rows</p>
          {visible.items.length > 0 && <ul className="lens-row-list" aria-label="Matching filing rows">
            {visible.items.map((row) => (
              <li key={row.source.pointer}>
                <button type="button" aria-pressed={record?.source.index === row.source.index}
                  onClick={() => setSelected(row.source.index)}>
                  <strong>{row.source.filingId ?? 'No filing ID'}</strong>
                  <span>{sourceForm(row)} · row {row.source.index + 1}</span>
                </button>
              </li>
            ))}
          </ul>}
          <Pagination name="source" {...visible} onPage={(next) => { setPage(next); setSelected(null) }} />
        </div>
        {record ? <div className="lens-detail" key={record.source.pointer}>
          <header className="lens-detail-header">
            <div><p className="field-label">Source row {record.source.index + 1}</p>
              <h3>{record.source.filingId ?? 'Filing without an ID'}</h3>
            </div>
            <button type="button" className="secondary-button" onClick={(event) => inspect(record.source, event.currentTarget)}
              aria-label={`Open evidence for ${sourceLabel(record.source)}`}>
              Open evidence <ArrowUpRight size={15} aria-hidden="true" />
            </button>
          </header>
          <div className="lens-compare">
            <section><h4>Raw source</h4><SourceJson text={details.rawRows[record.source.index] ?? ''} label="Raw source filing JSON" /></section>
            <section><h4>Interpreted record</h4><InterpretedRecord record={record} /></section>
          </div>
          <RecordDecisions record={record} details={details} inspect={inspect} />
        </div> : <p className="lens-detail lens-empty">{report.records.length
          ? 'No source rows match this search.' : 'This dataset has no filing rows to inspect.'}</p>}
      </div>
    </section>
  )
}
