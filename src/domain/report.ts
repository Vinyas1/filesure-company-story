import { buildStory, compareYears, profitMargin } from './financials'
import { jsonObject, normalizeRecord } from './normalize'
import { auditObservations, buildTimeline, findLoanIssues, reconcileFilings } from './reconcile'
import { envelopeSchema } from './schema'
import type { AuditIssue, DatasetSource, IssueCode, JsonValue, ProcessResult } from './types'

export const MAX_DATASET_BYTES = 5 * 1024 * 1024
export const MAX_DATASET_ROWS = 10_000

export function freezeDatasetSource(source: DatasetSource): DatasetSource {
  const value = source.original
  const pending = [value]
  while (pending.length) {
    const item = pending.pop()
    if (item && typeof item === 'object') {
      for (const child of Object.values(item)) pending.push(child as JsonValue)
      Object.freeze(item)
    }
  }
  return Object.freeze(source)
}

function inspectJsonTokens(text: string) {
  let stringStart = -1
  let escapedOffset = -1
  let duplicateKey: string | undefined
  const objectKeys: Set<string>[] = []
  const withQuotedNumbers = text.replace(/[{}"\\]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (token, offset: number) => {
    if (offset === escapedOffset) return token
    if (token === '\\') {
      escapedOffset = offset + 1
      return token
    }
    if (token === '"') {
      if (stringStart < 0) {
        stringStart = offset
      } else {
        let next = offset + 1
        while (text[next] === ' ' || text[next] === '\t' || text[next] === '\n' || text[next] === '\r') next++
        if (text[next] === ':') {
          const key = JSON.parse(text.slice(stringStart, offset + 1)) as string
          const keys = objectKeys.at(-1)!
          if (keys.has(key)) duplicateKey ??= key
          keys.add(key)
        }
        stringStart = -1
      }
      return token
    }
    if (stringStart >= 0) return token
    if (token === '{') {
      objectKeys.push(new Set())
      return token
    }
    if (token === '}') {
      objectKeys.pop()
      return token
    }
    return `"${token}"`
  })
  return { withQuotedNumbers, duplicateKey }
}

export function processDataset(text: string, datasetId = 'dataset'): ProcessResult {
  const fail = (code: IssueCode, message: string): ProcessResult => ({
    ok: false, originalText: text, issues: [{ code, message, severity: 'error', sources: [] }],
  })
  if (text.length > MAX_DATASET_BYTES || new TextEncoder().encode(text).byteLength > MAX_DATASET_BYTES) {
    return fail('file-limit', 'The dataset exceeds the 5 MiB input limit.')
  }

  let original: JsonValue
  try {
    original = JSON.parse(text) as JsonValue
  } catch {
    return fail('invalid-json', 'The input must be a valid JSON document.')
  }
  const entries = jsonObject(original)?.filings
  if (Array.isArray(entries) && entries.length > MAX_DATASET_ROWS) {
    return fail('row-limit', 'The dataset exceeds the 10,000 filing row limit.')
  }
  // JSON.parse accepts repeated object keys and retains the last value.
  // Check the source before any of those values can inform the report.
  const { withQuotedNumbers, duplicateKey } = inspectJsonTokens(text)
  if (duplicateKey !== undefined) {
    return fail('duplicate-json-key', `A JSON object repeats the property ${JSON.stringify(duplicateKey)}. Each property must occur once per object.`)
  }
  const checked = envelopeSchema.safeParse(original)
  if (!checked.success) {
    return {
      ok: false, originalText: text,
      issues: checked.error.issues.map((issue) => ({
        code: 'invalid-envelope', severity: 'error', message: issue.message,
        field: issue.path.map(String).join('.') || undefined, sources: [],
      })),
    }
  }

  // JSON syntax is already validated. Quote only numeric tokens in a second
  // parse so money can use the exact decimal spelling, including exponents.
  const tokenized = JSON.parse(withQuotedNumbers) as JsonValue
  const numericRows = jsonObject(tokenized)?.filings as readonly JsonValue[]
  const rows = entries as readonly JsonValue[]
  const source = freezeDatasetSource({ id: datasetId, text, original })
  const normalized = rows.map((row, index) => normalizeRecord(row, numericRows[index], index, datasetId))
  const records = normalized.map(({ record }) => record)
  const reconciled = reconcileFilings(records, numericRows)
  const { observations, gaps, issues: financialIssues } = auditObservations(reconciled.observations)
  const issues: AuditIssue[] = [
    ...normalized.flatMap((row) => row.issues), ...reconciled.issues, ...financialIssues,
    ...findLoanIssues(reconciled.groups),
  ]
  const latest = observations.findLast((row) => row.status === 'selected' && (row.revenue || row.profit)) ?? null
  const margin = latest ? profitMargin(latest) : null
  const hasPartialRows = issues.some((issue) => issue.severity === 'error' || issue.code === 'unknown-form')

  return {
    ok: true,
    report: {
      company: checked.data.company,
      note: checked.data.note,
      source, records, issues, observations, gaps, latest, margin,
      status: records.length === 0 ? 'empty' : hasPartialRows ? 'partial' : 'ready',
      decisions: reconciled.decisions,
      comparisons: compareYears(observations),
      timeline: buildTimeline(reconciled.groups),
      story: buildStory(observations, latest, margin, issues),
    },
  }
}
