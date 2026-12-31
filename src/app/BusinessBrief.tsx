import { Printer } from 'lucide-react'
import { memo } from 'react'
import { formatPaise } from '../domain/financials'
import type { AuditIssue, CompanyReport, Money, SourceRef } from '../domain/types'
import type { ActiveDataset } from './DatasetPlayground'
import { eventDetail } from './CompanyJourney'
import { SectionHeading, sourceLabel } from './components'
import { chartSlots, formatFiled } from './presentation'

function References({ sources }: { sources: readonly SourceRef[] }) {
  if (!sources.length) return null
  const shown = sources.slice(0, 4)
  return <span className="brief-references">
    {shown.map(sourceLabel).join(', ')}{sources.length > shown.length && ` and ${sources.length - shown.length} more in Data Lens`}
  </span>
}

function exact(money: Money | null | undefined) {
  return money ? formatPaise(money.paise) : 'Unavailable'
}

function keyEvents(report: CompanyReport) {
  const events = report.timeline.flatMap(({ events }) => events)
  const incorporation = events.find(({ form }) => form === 'Incorporation')
  const latestAccounts = events.find(({ record }) => record.source.pointer === report.latest?.selected?.pointer)
  const other = events.filter((event) => event !== incorporation && event !== latestAccounts &&
    event.form !== 'Accounts' && event.form !== 'Annual return')
  const chosen = new Set([incorporation, ...other.slice(-6), latestAccounts].filter(Boolean))
  const major = events.filter((event) => chosen.has(event))
  return major.length ? major : events.slice(-6)
}

function majorIssues(report: CompanyReport) {
  const grouped = new Map<AuditIssue['code'], { issue: AuditIssue; count: number }>()
  for (const issue of report.issues) {
    if (issue.severity === 'info') continue
    const group = grouped.get(issue.code)
    if (group) group.count++
    else grouped.set(issue.code, { issue, count: 1 })
  }
  const priorities: AuditIssue['code'][] = ['revenue-outlier', 'loan-date-conflict', 'missing-fy', 'ambiguous-accounts', 'conflicting-id']
  const rank = (issue: AuditIssue) => {
    const index = priorities.indexOf(issue.code)
    return index < 0 ? priorities.length : index
  }
  return [...grouped.values()].sort((left, right) => rank(left.issue) - rank(right.issue))
}

export function BriefAction() {
  return <section id="brief" className="report-section" aria-labelledby="brief-action-heading">
    <div className="panel brief-action">
      <SectionHeading id="brief-action-heading" title="Business brief">
        Print the report or save it as a PDF with its source references.
      </SectionHeading>
      <button type="button" className="primary-link" onClick={() => window.print()}>
        <Printer size={16} aria-hidden="true" /> Print business brief
      </button>
    </div>
  </section>
}

export const BusinessBrief = memo(function BusinessBrief({ active }: { active: ActiveDataset }) {
  const { report } = active
  const latest = report.latest
  const slots = chartSlots(report, 'revenue')
  const visible = slots.slice(-12)
  const gaps = new Map(report.gaps.map((gap) => [`gap-${gap.first.label}`, gap]))
  const issues = majorIssues(report)
  const issueLimit = 8
  const events = keyEvents(report)
  const facts = report.story.filter(({ kind }) => kind === 'fact')
  const margin = report.margin

  return <article className="business-brief" aria-labelledby="brief-title">
    <header className="brief-header">
      <p className="brief-kicker">FileSure · Business brief</p>
      <h1 id="brief-title">{report.company}</h1>
      <p>{active.sample ? 'Fictional sample dataset. The company and all figures are made up.'
        : 'Local dataset for fictional analysis. The company records and figures are unverified.'}</p>
      <p className="brief-references">Dataset {active.name} · {report.records.length.toLocaleString('en-IN')} source rows</p>
    </header>
    <section>
      <h2>Executive summary</h2>
      {facts.length ? facts.map((claim) => <p key={claim.text}>{claim.text} <References sources={claim.sources} /></p>)
        : <p>The available source rows do not support a financial summary.</p>}
      {report.status === 'empty' && <p>The dataset contains no filing rows.</p>}
      {report.status === 'partial' && <p>Some source rows or fields could not be interpreted. This brief reflects the usable data.</p>}
    </section>
    <section>
      <h2>{latest ? `Latest reported financials · FY ${latest.fy.label}` : 'Latest reported financials'}</h2>
      {latest ? <dl className="brief-kpis">
        <div><dt>Reported revenue</dt><dd>{exact(latest.revenue)}</dd>
          <References sources={latest.revenue ? [latest.revenue.source] : latest.sources} /></div>
        <div><dt>Reported profit</dt><dd>{exact(latest.profit)}</dd>
          <References sources={latest.profit ? [latest.profit.source] : latest.sources} /></div>
        <div><dt>Calculated profit margin</dt><dd>{margin?.status === 'available' ? `${margin.value.toFixed(1)}%` : 'Unavailable'}</dd>
          <References sources={margin?.sources ?? latest.sources} /></div>
      </dl> : <p>No usable reported financial values are available.</p>}
    </section>
    <section>
      <h2>Financial-year performance</h2>
      {visible.length ? <>
        <p>Amounts are exact normalized INR. The calculated margin is rounded to one decimal place.</p>
        {visible.length < slots.length && <p>The brief shows the 12 most recent financial-year entries, including gaps. Older periods remain available in the report.</p>}
        <table className="brief-table">
          <thead><tr><th scope="col">Financial year</th><th scope="col">Revenue</th><th scope="col">Profit</th><th scope="col">Source references</th></tr></thead>
          <tbody>{visible.map((slot) => <tr key={slot.key}>
            <th scope="row">{slot.fullLabel}{slot.flagged && <small>Revenue caution</small>}
              {slot.row?.status === 'unresolved' && <small>Unresolved</small>}
            </th>
            {slot.row ? <><td>{exact(slot.row.revenue)}</td><td>{exact(slot.row.profit)}</td>
              <td><References sources={slot.row.sources} /></td></> : <><td colSpan={2}>Accounts missing</td>
              <td><References sources={gaps.get(slot.key)?.sources ?? []} /></td></>}
          </tr>)}</tbody>
        </table>
      </> : <p>No Accounts periods are available.</p>}
    </section>
    <section>
      <h2>Major company events</h2>
      {events.length ? <ul className="brief-events">{events.map((event) => {
        const detail = eventDetail(event)
        return <li key={event.record.source.pointer}>
          <strong>Filed {formatFiled(event.filed.iso)} · {event.form}</strong>{event.fy && ` · FY ${event.fy.label}`}
          {detail && <span> · {detail}</span>} <References sources={event.sources} />
        </li>
      })}</ul> : <p>No filings with usable filed dates are available.</p>}
    </section>
    <section>
      <h2>Anomalies and limitations</h2>
      {issues.length ? <ul className="brief-issues">{issues.slice(0, issueLimit).map(({ issue, count }) => (
        <li key={issue.code}><strong>{issue.severity === 'error' ? 'Data error' : 'Caution'}</strong>
          {issue.years?.length ? ` · FY ${issue.years.join(' to ')}` : ''} · {issue.message}
          {issue.code === 'revenue-outlier' && ' Comparisons involving this year are withheld.'}{' '}
          <References sources={issue.sources} />{count > 1 && ` · ${count - 1} more of this type in the integrity centre.`}
        </li>
      ))}</ul> : <p>No cautions or data errors were identified by the report rules.</p>}
      {issues.length > issueLimit && <p>See the integrity centre for {issues.length - issueLimit} additional types of issues.</p>}
      <p>Financial years come from the filings. Filed dates describe submissions. The dataset cannot establish filing completeness or event-effective dates.</p>
    </section>
  </article>
})
