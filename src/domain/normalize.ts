import { filingSchema, knownForms } from './schema'
import type {
  AuditIssue, FilingDate, FilingRecord, FinancialYear, JsonValue, Money, MoneyField, SourceRef, Unit,
} from './types'

const rupeesPerUnit = { rupees: 1, lakhs: 100_000, crores: 10_000_000 } as const
const paiseScale = { rupees: 2, lakhs: 7, crores: 9 } as const

export function jsonObject(value: JsonValue | undefined): Readonly<Record<string, JsonValue>> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Readonly<Record<string, JsonValue>>
}

export function filingDate(value: unknown): FilingDate | null {
  if (typeof value !== 'string' || value.length !== 10) return null
  const dayFirst = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  const iso = dayFirst ? `${dayFirst[3]}-${dayFirst[2]}-${dayFirst[1]}` : value
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso.startsWith('0000')) return null
  const calendarDate = new Date(`${iso}T00:00:00Z`)
  if (!Number.isFinite(calendarDate.valueOf()) || calendarDate.toISOString().slice(0, 10) !== iso) return null
  return { iso, format: dayFirst ? 'day-first' : 'iso' }
}

export function financialYear(startYear: number): FinancialYear {
  return { startYear, label: `${String(startYear).padStart(4, '0')}-${String((startYear + 1) % 100).padStart(2, '0')}` }
}

export function parseFinancialYear(value: unknown): FinancialYear | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return null
  const year = financialYear(Number(value.slice(0, 4)))
  return year.startYear > 0 && year.label === value ? year : null
}

function parseUnit(value: unknown): Unit | null {
  return value === 'rupees' || value === 'lakhs' || value === 'crores' ? value : null
}

export function normalizeMoney(input: {
  value: unknown
  token: JsonValue | undefined
  unit: Unit
  field: MoneyField
  source: SourceRef
}): Money | null {
  const { value, token, unit, field, source } = input
  if (typeof value !== 'number' || !Number.isFinite(value) || typeof token !== 'string') return null
  const decimal = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(token)
  if (!decimal) return null

  const fraction = decimal[3] ?? ''
  const coefficient = `${decimal[2]}${fraction}`.replace(/^0+/, '')
  let significantLength = coefficient.length
  while (significantLength > 0 && coefficient[significantLength - 1] === '0') significantLength--
  const shift = paiseScale[unit] + Number(decimal[4] ?? 0) - fraction.length + coefficient.length - significantLength
  if (significantLength && (!Number.isFinite(shift) || shift < 0 || significantLength + shift > 16)) return null
  const paise = significantLength ? Number(`${decimal[1]}${coefficient.slice(0, significantLength)}${'0'.repeat(shift)}`) : 0
  if (!Number.isSafeInteger(paise)) return null

  return { source, field, originalNumber: token, originalUnit: unit, rupeesPerUnit: rupeesPerUnit[unit], paise }
}

export function normalizeRecord(
  original: JsonValue,
  numericTokens: JsonValue | undefined,
  index: number,
  datasetId: string,
): { record: FilingRecord; issues: AuditIssue[] } {
  const raw = jsonObject(original)
  const tokens = jsonObject(numericTokens)
  const id = raw?.id
  const source: SourceRef = {
    datasetId, index, pointer: `/filings/${index}`, filingId: typeof id === 'string' && id.trim() ? id : null,
  }
  const issues: AuditIssue[] = []
  const addIssue = (code: AuditIssue['code'], message: string, field?: string, severity: AuditIssue['severity'] = 'error') => {
    issues.push({ code, message, field, severity, sources: [source] })
  }

  const form = raw?.form
  const filed = filingDate(raw?.filed)
  const fy = parseFinancialYear(raw?.financial_year)
  const parsed = filingSchema.safeParse(original)
  const money: Partial<Record<MoneyField, Money>> = {}
  if (!parsed.success) {
    if (typeof form === 'string' && !knownForms.has(form)) {
      addIssue('unknown-form', 'This filing form has no interpretation policy.', 'form', 'caution')
    } else {
      for (const error of parsed.error.issues) {
        addIssue('invalid-row', error.message, error.path.map(String).join('.') || undefined)
      }
    }
    return { record: { source, original, validated: null, filed, fy, money }, issues }
  }

  const validated = parsed.data
  if (!filed) addIssue('invalid-date', 'Expected a valid filed date in YYYY-MM-DD or DD/MM/YYYY.', 'filed')
  if (filed?.format === 'day-first') {
    addIssue('date-normalized', `Interpreted the day-first filed date as ${filed.iso}.`, 'filed', 'info')
  }
  const requiresFy = validated.form === 'Accounts' || validated.form === 'Annual return'
  if (!fy && (requiresFy || validated.financial_year !== null)) {
    addIssue('invalid-fy', 'Expected a consecutive financial year in YYYY-YY format.', 'financial_year')
  }

  const readMoney = (field: MoneyField, value: unknown, unit: Unit) => {
    const normalized = normalizeMoney({ field, value, token: tokens?.[field], unit, source })
    if (normalized) money[field] = normalized
    else addIssue('invalid-money', 'Expected a finite JSON number within the supported whole-paise precision and range.', field)
  }
  switch (validated.form) {
    case 'Accounts': {
      const unit = parseUnit(validated.unit)
      if (unit) {
        readMoney('revenue', validated.revenue, unit)
        readMoney('profit', validated.profit, unit)
      } else {
        addIssue('invalid-unit', 'Expected rupees, lakhs, or crores. Both financial amounts are unavailable.', 'unit')
      }
      break
    }
    case 'Incorporation':
      readMoney('capital_inr', validated.capital_inr, 'rupees')
      break
    case 'Share allotment':
      readMoney('raised_inr', validated.raised_inr, 'rupees')
      break
    case 'Loan registered':
    case 'Loan repaid':
      readMoney('amount_inr', validated.amount_inr, 'rupees')
      break
  }
  return { record: { source, original, validated, filed, fy, money }, issues }
}
