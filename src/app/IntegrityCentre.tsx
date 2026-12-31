import { AlertTriangle, CircleX, Info } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { AuditIssue, CompanyReport, IssueCode } from '../domain/types'
import { EvidenceLinks, SectionHeading } from './components'
import { pageOf, Pagination } from './Pagination'
import type { InspectSource } from './presentation'

const policy: Record<IssueCode, { title: string; handling: string }> = {
  'invalid-json': { title: 'Invalid JSON', handling: 'Processing stopped. The supplied text remains available.' },
  'duplicate-json-key': { title: 'Repeated JSON property', handling: 'Processing stopped to preserve the competing values.' },
  'file-limit': { title: 'Dataset exceeds the size limit', handling: 'Processing stopped before normalization.' },
  'row-limit': { title: 'Dataset exceeds the row limit', handling: 'Processing stopped before normalization.' },
  'invalid-envelope': { title: 'Invalid dataset structure', handling: 'Processing stopped before reading rows.' },
  'invalid-row': { title: 'Invalid filing row', handling: 'The original row remains available for inspection.' },
  'unknown-form': { title: 'Unfamiliar form', handling: 'The original filing remains available without interpretation.' },
  'invalid-date': { title: 'Unusable filed date', handling: 'The record stays in evidence and is omitted from the dated timeline.' },
  'invalid-fy': { title: 'Unusable financial year', handling: 'The record stays in evidence. Its filed date remains separate.' },
  'invalid-unit': { title: 'Unsupported monetary unit', handling: 'The source unit stays visible and the affected amounts are unavailable.' },
  'invalid-money': { title: 'Unusable monetary value', handling: 'The original value stays in evidence and the affected metric is unavailable.' },
  'date-normalized': { title: 'Day-first filing date', handling: 'The original date text is preserved alongside the normalized date.' },
  'equivalent-duplicate': { title: 'Equivalent filing copies', handling: 'Both original rows remain inspectable and contribute one observation.' },
  'conflicting-id': { title: 'Conflicting filing ID', handling: 'The competing source rows remain visible and financial selection is withheld.' },
  'revision-selected': { title: 'Revised accounts selected', handling: 'Both filings remain inspectable and the explicit later revision supplies the financial values.' },
  'ambiguous-accounts': { title: 'Unresolved Accounts selection', handling: 'All competing records remain visible and no figure is selected for the financial year.' },
  'missing-fy': { title: 'Missing Accounts period', handling: 'The chart leaves a gap and year-over-year comparison across it is unavailable.' },
  'revenue-outlier': { title: 'Unusual reported revenue', handling: 'The reported value stays visible. Comparisons touching this financial year are withheld.' },
  'loan-date-conflict': { title: 'Possible loan date conflict', handling: 'Both dates are shown as filed. The report leaves the loan’s status unresolved.' },
}

const severity: Record<AuditIssue['severity'], { label: string; icon: typeof Info; rank: number }> = {
  error: { label: 'Data error', icon: CircleX, rank: 0 },
  caution: { label: 'Caution', icon: AlertTriangle, rank: 1 },
  info: { label: 'Data decision', icon: Info, rank: 2 },
}

export function IntegrityCentre({ report, inspect }: { report: CompanyReport; inspect: InspectSource }) {
  const [page, setPage] = useState(0)
  const issues = useMemo(() => report.issues.toSorted((left, right) =>
    severity[left.severity].rank - severity[right.severity].rank), [report.issues])
  const visible = pageOf(issues, page, 12)
  return (
    <section id="integrity" className="report-section" aria-labelledby="integrity-heading">
      <SectionHeading id="integrity-heading" title="Data integrity centre">
        Source issues, their effect on the report, and the decisions applied.
      </SectionHeading>
      {issues.length ? <div className="integrity-grid">
        {visible.items.map((issue, index) => {
          const { label, icon: Icon } = severity[issue.severity]
          const { title, handling } = policy[issue.code]
          return (
            <article className="panel issue-card" key={`${issue.code}-${visible.start + index}`}>
              <div className="issue-topline">
                <span className={`severity severity-${issue.severity}`}><Icon size={14} aria-hidden="true" />{label}</span>
                {issue.years?.length && <span className="issue-year">FY {issue.years.join(' to ')}</span>}
              </div>
              <h3>{title}</h3>
              <p>{issue.message}</p>
              <div className="issue-handling"><strong>Handling</strong><p>{handling}</p></div>
              <EvidenceLinks sources={issue.sources} inspect={inspect} />
            </article>
          )
        })}
      </div> : <p className="panel notice">The pipeline recorded no audit issues.</p>}
      <Pagination name="integrity" {...visible} onPage={setPage} />
    </section>
  )
}
