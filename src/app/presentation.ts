import { formatPaise } from '../domain/financials'
import type { Calculation, CompanyReport, ComparisonReason, Observation, SourceRef } from '../domain/types'

export type EvidenceTrigger = HTMLElement | SVGElement
export type InspectSource = (source: SourceRef, trigger?: EvidenceTrigger) => void
export type Metric = 'revenue' | 'profit'

export const comparisonMessage: Record<ComparisonReason, string> = {
  'no-prior-year': 'No earlier Accounts in this dataset',
  'missing-prior-year': 'Adjacent financial year missing',
  'unresolved-year': 'Accounts selection unresolved',
  'flagged-year': 'Reported figure flagged for review',
  'missing-value': 'Required figure unavailable',
  'nonpositive-prior-revenue': 'Prior revenue must be positive',
  'nonpositive-revenue': 'Revenue must be positive',
}

const shortNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 })
const axisNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

export function formatFiled(iso: string) {
  return date.format(new Date(`${iso}T00:00:00Z`))
}

export function compactMoney(paise: number, axis = false): string {
  const rupees = Math.abs(paise) / 100
  const prefix = paise < 0 ? '−₹' : '₹'
  const number = axis ? axisNumber : shortNumber
  if (rupees >= 10_000_000) return `${prefix}${number.format(rupees / 10_000_000)} cr`
  if (rupees >= 100_000) return `${prefix}${number.format(rupees / 100_000)} L`
  return formatPaise(paise)
}

export function calculationText<T>(calculation: Calculation<T> | null, format: (value: T) => string) {
  if (!calculation) return 'Unavailable'
  return calculation.status === 'available' ? format(calculation.value) : comparisonMessage[calculation.reason]
}

export type ChartSlot = {
  key: string
  label: string
  fullLabel: string
  start: number
  row?: Observation
  value: number | null
  flagged: boolean
  missing: boolean
}

// The report already owns gaps and numerical decisions. Chart slots only
// arrange those report items for presentation, including compact gap ranges.
export function chartSlots(report: CompanyReport, metric: Metric): ChartSlot[] {
  const slots: ChartSlot[] = report.observations.map((row) => ({
    key: row.fy.label,
    label: row.fy.label.slice(-5),
    fullLabel: `FY ${row.fy.label}`,
    start: row.fy.startYear,
    row,
    value: row[metric]?.paise ?? null,
    flagged: row.cautions.length > 0,
    missing: false,
  }))
  for (const { first, last } of report.gaps) {
    const isRange = first.label !== last.label
    slots.push({
      key: `gap-${first.label}`,
      label: isRange ? `'${first.label.slice(2, 4)}–'${last.label.slice(-2)}` : first.label.slice(-5),
      fullLabel: isRange ? `FY ${first.label} through ${last.label}` : `FY ${first.label}`,
      start: first.startYear,
      value: null,
      flagged: false,
      missing: true,
    })
  }
  return slots.sort((left, right) => left.start - right.start)
}
