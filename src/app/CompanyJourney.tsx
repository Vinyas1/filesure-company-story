import { ArrowDownToLine, ArrowUpFromLine, Building2, CircleAlert, FileText, Landmark, Search, Users } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { formatPaise } from '../domain/financials'
import type { CompanyReport, TimelineEvent } from '../domain/types'
import { EvidenceLinks, SectionHeading } from './components'
import { pageOf, Pagination } from './Pagination'
import { formatFiled, type InspectSource } from './presentation'
import { journeyCategories, journeyMilestones, journeySourceCounts, type JourneyCategory, type JourneyMilestone, type JourneyOrder } from './journey'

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
  const selectedByYear = new Map(report.observations.map(({ fy, selected }) => [fy.label, selected]))
  for (const issue of report.issues) {
    if (issue.code === 'loan-date-conflict') {
      for (const { pointer } of issue.sources) cautions.set(pointer, 'Possible loan date conflict')
    } else if (issue.code === 'revenue-outlier') {
      const selected = selectedByYear.get(issue.years?.[0] ?? '')
      if (selected) cautions.set(selected.pointer, 'Revenue flagged for review')
    }
  }
  const superseded = new Set(report.decisions.filter(({ kind }) => kind === 'superseded')
    .flatMap(({ selected, sources }) => sources.filter(({ pointer }) => pointer !== selected?.pointer)
      .map(({ pointer }) => pointer)))
  const revisions = new Set(report.decisions.filter(({ kind }) => kind === 'superseded')
    .map(({ selected }) => selected?.pointer))
  return { cautions, superseded, revisions }
}

function FiledDate({ date }: { date: string }) {
  return <time dateTime={date} aria-label={`Filed ${date}`}><span>Filed</span> {formatFiled(date)}</time>
}

function MilestoneCard({ milestone, labels, inspect }: {
  milestone: JourneyMilestone
  labels: ReturnType<typeof journeyLabels>
  inspect: InspectSource
}) {
  const [page, setPage] = useState(0)
  const grouped = milestone.events.length > 1
  const visible = pageOf(milestone.events, page, 24)
  return (
    <li className="panel journey-day">
      <div className="journey-date"><FiledDate date={milestone.date} /></div>
      <div className="journey-events">
        <h3>{milestone.title}</h3>
        {visible.items.map((event) => {
          const { record, form, fy, sources } = event
          const Icon = eventIcons[form]
          const pointer = record.source.pointer
          const caution = labels.cautions.get(pointer)
          const detail = eventDetail(event)
          return (
            <div className="journey-event" key={pointer}>
              <span className="journey-icon"><Icon size={17} aria-hidden="true" /></span>
              <div className="journey-body">
                <div className="journey-title">
                  {grouped && <strong>{form}</strong>}
                  {fy && <span className="fy-tag">FY {fy.label}</span>}
                  {labels.superseded.has(pointer) && <span className="fy-tag">Superseded</span>}
                  {labels.revisions.has(pointer) && <span className="fy-tag revision-tag">Revision selected</span>}
                </div>
                {grouped && <FiledDate date={event.filed.iso} />}
                {detail && <p>{detail}</p>}
                {caution && <a href="#integrity" className="journey-caution"><CircleAlert size={14} aria-hidden="true" />{caution}</a>}
              </div>
              <EvidenceLinks sources={sources} inspect={inspect} />
            </div>
          )
        })}
        <Pagination name={`${milestone.title} filings`} {...visible} onPage={setPage} />
      </div>
    </li>
  )
}

export function CompanyJourney({ report, inspect }: { report: CompanyReport; inspect: InspectSource }) {
  const [category, setCategory] = useState<JourneyCategory>('all')
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<JourneyOrder>('oldest')
  const [page, setPage] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  const labels = useMemo(() => journeyLabels(report), [report])
  const counts = useMemo(() => journeySourceCounts(report), [report])
  const milestones = useMemo(() => journeyMilestones(report.timeline, category, query, order),
    [report.timeline, category, query, order])
  const visible = pageOf(milestones, page, 24)
  const hasFilters = category !== 'all' || !!query || order !== 'oldest'

  function resetFilters() {
    setCategory('all')
    setQuery('')
    setOrder('oldest')
    setPage(0)
    search.current?.focus()
  }

  return (
    <section id="journey" className="report-section" aria-labelledby="journey-heading">
      <SectionHeading id="journey-heading" title="Company journey">
        Timeline by filed date. Each milestone is ordered by its first matching filed date. Financial years are shown separately.
      </SectionHeading>
      <div className="panel journey-controls">
        <div className="journey-categories" role="group" aria-label="Filing category" aria-describedby="journey-count-help">
          {journeyCategories.map(({ id, label }) => (
            <button type="button" key={id} aria-pressed={category === id}
              onClick={() => { setCategory(id); setPage(0) }}>
              {label} <span>{counts[id]}</span>
            </button>
          ))}
        </div>
        <p id="journey-count-help">Filter counts are original filing rows. Milestones use filings with usable dates and recognised forms.</p>
        <div className="journey-search-controls">
          <div>
            <label htmlFor="journey-search" className="field-label">Search journey</label>
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input ref={search} type="search" id="journey-search" value={query} placeholder="Filing ID, type, person or lender"
                onChange={(event) => { setQuery(event.target.value); setPage(0) }} />
            </div>
          </div>
          <div>
            <label htmlFor="journey-order" className="field-label">Sort journey</label>
            <select id="journey-order" value={order} onChange={(event) => {
              setOrder(event.target.value === 'newest' ? 'newest' : 'oldest')
              setPage(0)
            }}>
              <option value="oldest">Oldest First</option>
              <option value="newest">Newest First</option>
            </select>
          </div>
          <button type="button" className="secondary-button" onClick={resetFilters} disabled={!hasFilters}>Reset filters</button>
        </div>
      </div>
      <p className="journey-results" role="status">{milestones.length} {milestones.length === 1 ? 'milestone' : 'milestones'}</p>
      {milestones.length ? (<>
        <ol className="journey-list">
          {visible.items.map((milestone) => <MilestoneCard
            key={`${category}:${query}:${milestone.key}`} milestone={milestone} labels={labels} inspect={inspect} />)}
        </ol>
        <Pagination name="journey" {...visible} onPage={setPage} />
      </>) : <p className="panel notice">{report.timeline.length
        ? 'No milestones match these filters. Try a different search or reset the filters.'
        : 'No filings with usable filed dates are available. Original rows remain in the Data Lens.'}</p>}
    </section>
  )
}
