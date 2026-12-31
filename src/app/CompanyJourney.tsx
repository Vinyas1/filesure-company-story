import { ArrowDownToLine, ArrowUpFromLine, Building2, CircleAlert, FileText, Landmark, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatPaise } from '../domain/financials'
import type { CompanyReport, TimelineEvent } from '../domain/types'
import { EvidenceLinks, SectionHeading } from './components'
import { pageOf, Pagination } from './Pagination'
import { formatFiled, type InspectSource } from './presentation'

const eventIcons = {
  'Incorporation': Building2,
  'Accounts': FileText,
  'Annual return': Users,
  'Share allotment': ArrowDownToLine,
  'Loan registered': Landmark,
  'Loan repaid': ArrowUpFromLine,
  'Director left': Users,
  'Director joined': Users,
}

export function eventDetail({ record }: TimelineEvent): string | null {
  const { validated, money } = record
  if (!validated) return null
  switch (validated.form) {
    case 'Incorporation':
      return [
        validated.directors.length ? `Directors listed: ${validated.directors.join(', ')}` : null,
        money.capital_inr ? `Reported capital ${formatPaise(money.capital_inr.paise)}` : null,
      ].filter(Boolean).join(' · ') || null
    case 'Accounts':
      return [
        money.revenue && `Revenue ${formatPaise(money.revenue.paise)}`,
        money.profit && `Profit ${formatPaise(money.profit.paise)}`,
      ].filter(Boolean).join(' · ') || null
    case 'Annual return':
      return `${validated.shareholders.toLocaleString('en-IN')} shareholders reported`
    case 'Share allotment':
      return `${validated.shares.toLocaleString('en-IN')} shares allotted${money.raised_inr
        ? ` · ${formatPaise(money.raised_inr.paise)} reported raised` : ''}`
    case 'Loan registered':
    case 'Loan repaid':
      return `${validated.lender}${money.amount_inr ? ` · ${formatPaise(money.amount_inr.paise)}` : ''}`
    case 'Director joined':
    case 'Director left':
      return validated.name
  }
}

function journeyLabels(report: CompanyReport) {
  const cautions = new Map<string, string>()
  for (const issue of report.issues) {
    if (issue.code === 'loan-date-conflict') {
      for (const { pointer } of issue.sources) cautions.set(pointer, 'Possible loan date conflict')
    } else if (issue.code === 'revenue-outlier') {
      const observation = report.observations.find((row) => row.fy.label === issue.years?.[0])
      if (observation?.selected) cautions.set(observation.selected.pointer, 'Revenue flagged for review')
    }
  }
  const superseded = new Set(report.decisions.filter(({ kind }) => kind === 'superseded')
    .flatMap(({ selected, sources }) => sources.filter(({ pointer }) => pointer !== selected?.pointer)
      .map(({ pointer }) => pointer)))
  const revisions = new Set(report.decisions.filter(({ kind }) => kind === 'superseded')
    .map(({ selected }) => selected?.pointer))
  return { cautions, superseded, revisions }
}

export function CompanyJourney({ report, inspect }: { report: CompanyReport; inspect: InspectSource }) {
  const [page, setPage] = useState(0)
  const { cautions, superseded, revisions } = useMemo(() => journeyLabels(report), [report])
  const eventsByDate = useMemo(() => report.timeline.flatMap(({ events }) => events), [report.timeline])
  const visible = pageOf(eventsByDate, page, 24)
  const days = new Map<string, TimelineEvent[]>()
  for (const event of visible.items) {
    const day = days.get(event.filed.iso)
    if (day) day.push(event)
    else days.set(event.filed.iso, [event])
  }

  return (
    <section id="journey" className="report-section" aria-labelledby="journey-heading">
      <SectionHeading id="journey-heading" title="Company journey">
        Timeline by filed date, with declared financial years shown separately.
      </SectionHeading>
      {report.timeline.length ? (<>
        <ol className="panel journey-list">
          {[...days].map(([date, events]) => (
            <li className="journey-day" key={date}>
              <time dateTime={date} aria-label={`Filed ${date}`}><span>Filed</span>{formatFiled(date)}</time>
              <div className="journey-events">
                {events.map((event) => {
                  const { record, form, fy, sources } = event
                  const Icon = eventIcons[form]
                  const detail = eventDetail(event)
                  const pointer = record.source.pointer
                  const caution = cautions.get(pointer)
                  return (
                    <article className="journey-event" key={pointer}>
                      <span className="journey-icon"><Icon size={17} aria-hidden="true" /></span>
                      <div className="journey-body">
                        <div className="journey-title">
                          <h3>{form}</h3>
                          {fy && <span className="fy-tag">FY {fy.label}</span>}
                          {superseded.has(pointer) && <span className="fy-tag">Superseded</span>}
                          {revisions.has(pointer) && <span className="fy-tag revision-tag">Revision selected</span>}
                        </div>
                        {detail && <p>{detail}</p>}
                        {caution && <a href="#integrity" className="journey-caution"><CircleAlert size={14} aria-hidden="true" />{caution}</a>}
                      </div>
                      <EvidenceLinks sources={sources} inspect={inspect} />
                    </article>
                  )
                })}
              </div>
            </li>
          ))}
        </ol>
        <Pagination name="journey" {...visible} onPage={setPage} />
      </>) : <p className="panel notice">No filings with usable filed dates are available.</p>}
    </section>
  )
}
