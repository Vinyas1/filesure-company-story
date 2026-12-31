import { jsonObject } from '../domain/normalize'
import { envelopeSchema, filingSchema } from '../domain/schema'
import type { AuditIssue, CompanyReport, FilingDecision, FilingRecord, SourceRef } from '../domain/types'

const fieldsByForm = new Map<string, ReadonlySet<string>>(filingSchema.options.map(({ shape }) =>
  [shape.form.value, new Set(Object.keys(shape))]))
const envelopeFields = new Set(Object.keys(envelopeSchema.shape))

export function sourceForm(record: FilingRecord) {
  const form = jsonObject(record.original)?.form
  return typeof form === 'string' && form.trim() ? form : 'Unidentified form'
}

export function filterSourceRows(records: readonly FilingRecord[], query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return records
  return records.filter((row) =>
    row.source.filingId?.toLowerCase().includes(needle) || sourceForm(row).toLowerCase().includes(needle))
}

// The pipeline has already validated this JSON. Scan its structural tokens to
// locate the original text of each row, including exact numeric spellings.
export function sourceRowText(text: string): string[] {
  const tokens = /["\\{}\[\],]/g
  const rows: string[] = []
  let depth = 0
  let stringStart = -1
  let rowStart = -1
  let match: RegExpExecArray | null
  while ((match = tokens.exec(text))) {
    const [token] = match
    const index = match.index
    if (stringStart >= 0) {
      if (token === '\\') tokens.lastIndex++
      else if (token === '"') {
        if (depth === 1 && rowStart < 0 && JSON.parse(text.slice(stringStart, index + 1)) === 'filings') {
          const array = /^\s*:\s*\[/.exec(text.slice(index + 1))
          if (array) {
            rowStart = index + 1 + array[0].length
            tokens.lastIndex = rowStart
            depth = 2
          }
        }
        stringStart = -1
      }
      continue
    }
    if (token === '"') stringStart = index
    else if (token === '{' || token === '[') depth++
    else if (rowStart >= 0 && depth === 2 && (token === ',' || token === ']')) {
      const raw = text.slice(rowStart, index).trim()
      if (raw) rows.push(raw)
      if (token === ']') break
      rowStart = index + 1
    } else if (token === '}' || token === ']') depth--
  }
  return rows
}

function bySource<T extends { sources: readonly SourceRef[] }>(items: readonly T[]) {
  const index = new Map<number, T[]>()
  for (const item of items) {
    for (const source of item.sources) {
      const related = index.get(source.index)
      if (!related) index.set(source.index, [item])
      else related.push(item)
    }
  }
  return index
}

export type ReportDetails = {
  rawRows: readonly string[]
  decisions: ReadonlyMap<number, readonly FilingDecision[]>
  issues: ReadonlyMap<number, readonly AuditIssue[]>
  extraFields: ReadonlyMap<number, readonly string[]>
  extraEnvelopeFields: readonly string[]
}

export function createReportDetails(report: CompanyReport): ReportDetails {
  const extraFields = new Map<number, string[]>()
  for (const record of report.records) {
    const raw = jsonObject(record.original)
    const keys = fieldsByForm.get(sourceForm(record))
    if (!raw || !keys) continue
    const extras = Object.keys(raw).filter((field) => !keys.has(field))
    if (extras.length) extraFields.set(record.source.index, extras)
  }
  return {
    rawRows: sourceRowText(report.source.text),
    decisions: bySource(report.decisions),
    issues: bySource(report.issues),
    extraFields,
    extraEnvelopeFields: Object.keys(jsonObject(report.source.original) ?? {}).filter((field) => !envelopeFields.has(field)),
  }
}
