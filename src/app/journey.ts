import type { CompanyReport, TimelineEvent } from '../domain/types'
import { sourceForm } from './reportDetails'

export const journeyCategories = [
  { id: 'all', label: 'All' },
  { id: 'financials', label: 'Financials' },
  { id: 'ownership', label: 'Ownership' },
  { id: 'leadership', label: 'Leadership' },
  { id: 'loans', label: 'Loans' },
] as const

export type JourneyCategory = typeof journeyCategories[number]['id']
export type JourneyOrder = 'oldest' | 'newest'

const formCategory: Record<TimelineEvent['form'], Exclude<JourneyCategory, 'all'>> = {
  Accounts: 'financials',
  'Annual return': 'ownership',
  'Share allotment': 'ownership',
  Incorporation: 'leadership',
  'Director joined': 'leadership',
  'Director left': 'leadership',
  'Loan registered': 'loans',
  'Loan repaid': 'loans',
}

export function journeySourceCounts(report: CompanyReport): Record<JourneyCategory, number> {
  const counts = { all: report.records.length, financials: 0, ownership: 0, leadership: 0, loans: 0 }
  for (const record of report.records) {
    const form = sourceForm(record)
    if (Object.hasOwn(formCategory, form)) counts[formCategory[form as TimelineEvent['form']]]++
  }
  return counts
}

function matches(event: TimelineEvent, term: string) {
  if (!term) return true
  if (event.form.toLowerCase().includes(term) ||
    event.sources.some(({ filingId }) => filingId?.toLowerCase().includes(term))) return true
  const filing = event.record.validated
  if (!filing) return false
  if ('directors' in filing) return filing.directors.some((director) => director.toLowerCase().includes(term))
  if ('name' in filing) return filing.name.toLowerCase().includes(term)
  return 'lender' in filing && filing.lender.toLowerCase().includes(term)
}

export type JourneyMilestone = {
  key: string
  date: string
  title: string
  events: readonly TimelineEvent[]
}

export function journeyMilestones(
  timeline: CompanyReport['timeline'], category: JourneyCategory, query: string, order: JourneyOrder,
): JourneyMilestone[] {
  const term = query.trim().toLowerCase()
  const grouped = new Map<string, { title: string; events: TimelineEvent[] }>()
  for (const day of timeline) {
    const events = day.events.filter((event) =>
      (category === 'all' || formCategory[event.form] === category) && matches(event, term))
    for (const event of events) {
      const fiscalYear = (event.form === 'Accounts' || event.form === 'Annual return') ? event.fy : null
      const isDirector = event.form === 'Director joined' || event.form === 'Director left'
      const key = fiscalYear ? `fy-${fiscalYear.label}` : isDirector ? `directors-${day.date}` : event.record.source.pointer
      const group = grouped.get(key)
      if (group) group.events.push(event)
      else grouped.set(key, {
        title: fiscalYear ? `FY ${fiscalYear.label} filings` : isDirector ? 'Director changes' : event.form,
        events: [event],
      })
    }
  }
  const milestones = Array.from(grouped, ([key, { title, events }]) => ({
    key, title: events.length === 1 ? events[0]!.form : title, date: events[0]!.filed.iso, events,
  }))
  // The report timeline is oldest-first. A group's first retained filing anchors
  // its position, while each related filing keeps its own date inside the card.
  return order === 'newest' ? milestones.reverse() : milestones
}
