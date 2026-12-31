import { MAX_DATASET_BYTES, processDataset } from '../domain/report'
import type { AuditIssue, CompanyReport } from '../domain/types'
import { createReportDetails, type ReportDetails } from './reportDetails'

export type ImportRequest = { file: File; datasetId: string }
export type ImportResult =
  | { ok: true; report: CompanyReport; details: ReportDetails }
  | { ok: false; message: string }

function importError(issues: readonly AuditIssue[], text: string) {
  const first = issues[0]
  switch (first?.code) {
    case 'invalid-json':
      return text.trim() ? 'Invalid JSON. Check the syntax and try the file again.' : 'The file is empty. Choose a JSON file containing a company and filings array.'
    case 'invalid-envelope':
      return 'Invalid dataset structure. Use a company name and a filings array, with an optional text note.'
    default:
      return first?.message ?? 'This file could not be processed.'
  }
}

export async function prepareImport({ file, datasetId }: ImportRequest): Promise<ImportResult> {
  if (file.size > MAX_DATASET_BYTES) return { ok: false, message: 'This file exceeds the 5 MiB size limit.' }
  try {
    const bytes = await file.arrayBuffer()
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    } catch {
      return { ok: false, message: 'This file is not encoded as UTF-8. Save it as UTF-8 JSON and try again.' }
    }
    const result = processDataset(text, datasetId)
    if (!result.ok) return { ok: false, message: importError(result.issues, text) }
    return { ok: true, report: result.report, details: createReportDetails(result.report) }
  } catch {
    return { ok: false, message: 'The browser could not read or process this file. Try choosing it again.' }
  }
}
