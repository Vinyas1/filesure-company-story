import type { ValidatedFiling } from './schema'

export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue }
export type SourceRef = Readonly<{
  datasetId: string
  index: number
  pointer: `/filings/${number}`
  filingId: string | null
}>

export type DatasetSource = Readonly<{
  id: string
  text: string
  original: JsonValue
}>

export type FinancialYear = Readonly<{ label: string; startYear: number }>
export type FilingDate = Readonly<{ iso: string; format: 'iso' | 'day-first' }>
export type Unit = 'rupees' | 'lakhs' | 'crores'
export type MoneyField = 'revenue' | 'profit' | 'capital_inr' | 'raised_inr' | 'amount_inr'

export type Money = Readonly<{
  source: SourceRef
  field: MoneyField
  originalNumber: string
  originalUnit: Unit
  rupeesPerUnit: number
  paise: number
}>

export type FilingRecord = Readonly<{
  source: SourceRef
  original: JsonValue
  validated: ValidatedFiling | null
  filed: FilingDate | null
  fy: FinancialYear | null
  money: Readonly<Partial<Record<MoneyField, Money>>>
}>

export type IssueCode =
  | 'invalid-json' | 'duplicate-json-key' | 'file-limit' | 'row-limit' | 'invalid-envelope'
  | 'invalid-row' | 'unknown-form' | 'invalid-date' | 'invalid-fy' | 'invalid-unit' | 'invalid-money'
  | 'date-normalized' | 'equivalent-duplicate' | 'conflicting-id' | 'revision-selected'
  | 'ambiguous-accounts' | 'missing-fy' | 'revenue-outlier' | 'loan-date-conflict'

export type AuditIssue = Readonly<{
  code: IssueCode
  severity: 'info' | 'caution' | 'error'
  message: string
  sources: readonly SourceRef[]
  field?: string
  years?: readonly string[]
}>

export type FilingDecision = Readonly<{
  kind: 'duplicate' | 'conflict' | 'selected' | 'superseded' | 'unresolved'
  reason: string
  sources: readonly SourceRef[]
  selected?: SourceRef
  fy?: FinancialYear
}>

export type Observation = Readonly<{
  fy: FinancialYear
  status: 'selected' | 'unresolved'
  selected: SourceRef | null
  sources: readonly SourceRef[]
  revenue: Money | null
  profit: Money | null
  cautions: readonly AuditIssue[]
}>

export type CoverageGap = Readonly<{
  first: FinancialYear
  last: FinancialYear
  sources: readonly SourceRef[]
}>

export type ComparisonReason =
  | 'no-prior-year' | 'missing-prior-year' | 'unresolved-year' | 'flagged-year'
  | 'missing-value' | 'nonpositive-prior-revenue' | 'nonpositive-revenue'

export type Calculation<T> =
  | Readonly<{ status: 'available'; value: T; inputs: readonly Money[]; sources: readonly SourceRef[] }>
  | Readonly<{ status: 'unavailable'; reason: ComparisonReason; sources: readonly SourceRef[] }>

export type ProfitChange = Readonly<{
  paise: bigint
  transition: 'profit-to-loss' | 'loss-to-profit' | null
}>

export type YearComparison = Readonly<{
  fy: FinancialYear
  priorFy: FinancialYear | null
  revenueGrowthPercent: Calculation<number>
  profitChange: Calculation<ProfitChange>
}>

export type TimelineEvent = Readonly<{
  filed: FilingDate
  fy: FinancialYear | null
  form: ValidatedFiling['form']
  sources: readonly SourceRef[]
  record: FilingRecord
}>

export type TimelineDay = Readonly<{ date: string; events: readonly TimelineEvent[] }>
export type StoryClaim = Readonly<{
  kind: 'fact' | 'calculation' | 'caution'
  text: string
  sources: readonly SourceRef[]
}>

export type CompanyReport = Readonly<{
  company: string
  note: string | undefined
  status: 'ready' | 'partial' | 'empty'
  source: DatasetSource
  records: readonly FilingRecord[]
  decisions: readonly FilingDecision[]
  issues: readonly AuditIssue[]
  observations: readonly Observation[]
  gaps: readonly CoverageGap[]
  comparisons: readonly YearComparison[]
  timeline: readonly TimelineDay[]
  latest: Observation | null
  margin: Calculation<number> | null
  story: readonly StoryClaim[]
}>

export type ProcessResult =
  | Readonly<{ ok: true; report: CompanyReport }>
  | Readonly<{ ok: false; originalText: string; issues: readonly AuditIssue[] }>
