import { financialYear, jsonObject } from './normalize'
import type {
  AuditIssue, CoverageGap, FilingDecision, FilingRecord, JsonValue, Observation, SourceRef, TimelineDay,
  TimelineEvent,
} from './types'

type FilingGroup = {
  records: FilingRecord[]
  representative: FilingRecord
  conflicting: boolean
}

function equivalent(left: JsonValue, right: JsonValue | undefined, ignored: ReadonlySet<string>): boolean {
  const pending: [JsonValue, JsonValue | undefined, boolean][] = [[left, right, true]]
  while (pending.length) {
    const [first, second, isRoot] = pending.pop()!
    if (first === second) continue
    if (Array.isArray(first)) {
      if (!Array.isArray(second) || first.length !== second.length) return false
      for (const [index, item] of first.entries()) pending.push([item, second[index], false])
      continue
    }
    const firstObject = jsonObject(first)
    const secondObject = jsonObject(second)
    if (!firstObject || !secondObject) return false
    const keys = Object.keys(firstObject).filter((key) => !isRoot || !ignored.has(key))
    const secondCount = Object.keys(secondObject).filter((key) => !isRoot || !ignored.has(key)).length
    if (keys.length !== secondCount) return false
    for (const key of keys) {
      if (!Object.hasOwn(secondObject, key)) return false
      pending.push([firstObject[key]!, secondObject[key], false])
    }
  }
  return true
}

function copiesAgree(first: FilingRecord, copy: FilingRecord, numericRows: readonly JsonValue[]): boolean {
  if (!first.filed || first.filed.iso !== copy.filed?.iso) return false
  const ignored = new Set(['filed'])
  for (const money of Object.values(first.money)) {
    const other = copy.money[money.field]
    if (other?.paise === money.paise && other.originalUnit === money.originalUnit) ignored.add(money.field)
  }
  // Check both parsed fields and numeric tokens. Exact tokens guard against
  // treating two unsupported source amounts as equal after JSON rounding.
  return equivalent(first.original, copy.original, ignored) &&
    equivalent(numericRows[first.source.index]!, numericRows[copy.source.index], ignored)
}

export function reconcileFilings(records: readonly FilingRecord[], numericRows: readonly JsonValue[]) {
  const issues: AuditIssue[] = []
  const decisions: FilingDecision[] = []
  const byId = new Map<string | number, FilingRecord[]>()
  for (const record of records) {
    const key = record.source.filingId ?? record.source.index
    const group = byId.get(key)
    if (group) group.push(record)
    else byId.set(key, [record])
  }

  const groups: FilingGroup[] = []
  for (const copies of byId.values()) {
    const first = copies[0]!
    const sources = copies.map(({ source }) => source)
    if (copies.length === 1) {
      groups.push({ records: copies, representative: first, conflicting: false })
      continue
    }

    const match = copies.every((copy) => copiesAgree(first, copy, numericRows))
    if (match) {
      const representative = copies.find((copy) => copy.filed?.format === 'iso') ?? first
      const reason = 'Same filing ID, equivalent source fields, and the same normalized filed date.'
      decisions.push({ kind: 'duplicate', reason, sources, selected: representative.source })
      issues.push({ code: 'equivalent-duplicate', severity: 'info', message: reason, sources })
      groups.push({ records: copies, representative, conflicting: false })
    } else {
      const reason = 'Rows sharing this filing ID disagree or lack a comparable filed date.'
      decisions.push({ kind: 'conflict', reason, sources })
      issues.push({ code: 'conflicting-id', severity: 'error', message: reason, sources })
      groups.push({ records: copies, representative: first, conflicting: true })
    }
  }

  const accountsByYear = new Map<number, FilingGroup[]>()
  for (const group of groups) {
    const recordsByYear = new Map<number, FilingRecord[]>()
    for (const record of group.records) {
      if (!record.fy || jsonObject(record.original)?.form !== 'Accounts') continue
      const year = record.fy.startYear
      const records = recordsByYear.get(year)
      if (records) records.push(record)
      else recordsByYear.set(year, [record])
    }
    for (const [year, records] of recordsByYear) {
      // The ID conflict retains the whole group. A financial period only
      // needs its own candidates, even if that ID recurs across many years.
      const candidate = records.length === group.records.length ? group : { ...group, records }
      const candidates = accountsByYear.get(year)
      if (candidates) candidates.push(candidate)
      else accountsByYear.set(year, [candidate])
    }
  }

  const observations: Observation[] = []
  for (const [year, candidates] of [...accountsByYear].sort(([first], [second]) => first - second)) {
    const fy = financialYear(year)
    const sources = candidates.flatMap((group) => group.records.map(({ source }) => source))
    const validCandidates = candidates.filter(({ representative, conflicting }) =>
      !conflicting && representative.validated?.form === 'Accounts')
      .map(({ representative }) => representative)
    let selected: FilingRecord | undefined

    if (validCandidates.length === candidates.length) {
      if (validCandidates.length === 1) {
        selected = validCandidates[0]
      } else if (validCandidates.every((row) => row.filed && row.money.revenue && row.money.profit)) {
        const revised = validCandidates.filter((row) => row.validated?.note?.trim().toLowerCase() === 'revised')
        const revision = revised[0]
        if (revised.length === 1 && revision?.filed &&
          validCandidates.every((row) => row === revision || row.filed!.iso < revision.filed!.iso)) {
          selected = revision
          const reason = 'The sole explicitly revised Accounts filing has a later filed date than every competing version.'
          issues.push({ code: 'revision-selected', severity: 'info', message: reason, sources, years: [fy.label] })
          for (const candidate of candidates) {
            if (candidate.representative === revision) continue
            decisions.push({
              kind: 'superseded', reason, fy,
              sources: [...candidate.records.map(({ source }) => source), revision.source],
              selected: revision.source,
            })
          }
        }
      }
    }

    if (selected) {
      const reason = candidates.length === 1
        ? 'One unambiguous Accounts filing represents this financial year.'
        : 'The explicit later revision represents this financial year.'
      decisions.push({ kind: 'selected', reason, fy, sources, selected: selected.source })
    } else {
      const reason = 'A usable Accounts version could not be selected for this financial year.'
      decisions.push({ kind: 'unresolved', reason, fy, sources })
      issues.push({ code: 'ambiguous-accounts', severity: 'error', message: reason, sources, years: [fy.label] })
    }
    observations.push({
      fy, sources, status: selected ? 'selected' : 'unresolved', selected: selected?.source ?? null,
      revenue: selected?.money.revenue ?? null, profit: selected?.money.profit ?? null, cautions: [],
    })
  }
  return { groups, decisions, issues, observations }
}

export function buildTimeline(groups: readonly FilingGroup[]): TimelineDay[] {
  const eventsByDay = new Map<string, TimelineEvent[]>()
  for (const group of groups) {
    for (const record of group.conflicting ? group.records : [group.representative]) {
      if (!record.filed || !record.validated) continue
      const event: TimelineEvent = {
        filed: record.filed, fy: record.fy, form: record.validated.form, record,
        sources: group.conflicting ? [record.source] : group.records.map(({ source }) => source),
      }
      const day = eventsByDay.get(record.filed.iso)
      if (day) day.push(event)
      else eventsByDay.set(record.filed.iso, [event])
    }
  }
  return [...eventsByDay.keys()].sort().map((date) => ({ date, events: eventsByDay.get(date)! }))
}

export function findLoanIssues(groups: readonly FilingGroup[]): AuditIssue[] {
  type LoanEntry = { date: string; source: SourceRef }
  const byLoanKey = new Map<string, { registrations: LoanEntry[]; repayments: LoanEntry[] }>()
  for (const { representative: row, conflicting } of groups) {
    if (conflicting || !row.filed || !row.money.amount_inr || !row.validated) continue
    const { form } = row.validated
    if (form !== 'Loan registered' && form !== 'Loan repaid') continue
    const key = JSON.stringify([row.validated.lender, row.money.amount_inr.paise])
    const loan = byLoanKey.get(key) ?? { registrations: [], repayments: [] }
    const entry = { date: row.filed.iso, source: row.source }
    if (form === 'Loan registered') loan.registrations.push(entry)
    else loan.repayments.push(entry)
    byLoanKey.set(key, loan)
  }

  const issues: AuditIssue[] = []
  for (const { registrations, repayments } of byLoanKey.values()) {
    const earliestRepayment = repayments.reduce<string | null>((earliest, { date }) =>
      earliest === null || date < earliest ? date : earliest, null)
    const latestRegistration = registrations.reduce<string | null>((latest, { date }) =>
      latest === null || date > latest ? date : latest, null)
    if (!earliestRepayment || !latestRegistration || earliestRepayment >= latestRegistration) continue
    const sources = [
      ...repayments.filter(({ date }) => date < latestRegistration),
      ...registrations.filter(({ date }) => date > earliestRepayment),
    ].map(({ source }) => source)
    issues.push({
      code: 'loan-date-conflict', severity: 'caution', sources, field: 'filed',
      message: 'At least one repayment filed date precedes a registration filed date for the same reported lender and amount. A loan identifier would be needed to establish a link.',
    })
  }
  return issues
}

export function auditObservations(observations: readonly Observation[]) {
  const gaps: CoverageGap[] = []
  const issues: AuditIssue[] = []
  const audited = observations.map((current, index) => {
    const prior = observations[index - 1]
    const next = observations[index + 1]
    if (prior && current.fy.startYear - prior.fy.startYear > 1) {
      const first = financialYear(prior.fy.startYear + 1)
      const last = financialYear(current.fy.startYear - 1)
      const sources = [...prior.sources, ...current.sources]
      gaps.push({ first, last, sources })
      const years = first.label === last.label ? [first.label] : [first.label, last.label]
      issues.push({
        code: 'missing-fy', severity: 'caution', sources, years,
        message: `This dataset has no Accounts rows for FY ${years.join(' through ')}.`,
      })
    }

    if (!prior?.revenue || !current.revenue || !next?.revenue ||
      prior.fy.startYear + 1 !== current.fy.startYear || current.fy.startYear + 1 !== next.fy.startYear ||
      current.revenue.paise <= 0 ||
      BigInt(current.revenue.paise) * 5n > BigInt(prior.revenue.paise) ||
      BigInt(current.revenue.paise) * 5n > BigInt(next.revenue.paise)) return current

    const issue: AuditIssue = {
      code: 'revenue-outlier', severity: 'caution', field: 'revenue', years: [current.fy.label],
      message: 'Reported revenue is at or below 20% of both adjacent financial years. The value and declared unit are retained as filed. The cause is unknown.',
      sources: [prior.revenue.source, current.revenue.source, next.revenue.source],
    }
    issues.push(issue)
    return { ...current, cautions: [issue] }
  })
  return { observations: audited, gaps, issues }
}
