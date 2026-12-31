import { expect, it } from 'vitest'
import { prepareImport } from '../src/app/importDataset'
import { createReportDetails } from '../src/app/reportDetails'
import { freezeDatasetSource, processDataset } from '../src/domain/report'
import { financialYear } from '../src/domain/normalize'

function read(text: string) {
  const result = processDataset(text, 'release-fixture')
  if (!result.ok) throw new Error(result.issues[0]?.message)
  return result.report
}

it('keeps escaped quotes, Unicode, nested objects and exact numeric spellings in immutable source evidence', () => {
  const row = String.raw`{"id":"R-\u0967","form":"Accounts","filed":"2025-07-09","financial_year":"2024-25","note":"Unicode ₹ नमस्ते 🌿, a quote \" and a slash \\","unit":"lakhs","revenue":1.2300E+1,"profit":-0e+400,"extra":{"nested":[{"name":"a,b ] }","n":1e-314}]}}`
  const input = String.raw`{"company":"A \u092D\u093E\u0930\u0924 company","fil\u0069ngs":[${row}]}`
  const report = read(input)
  const record = report.records[0]
  expect(createReportDetails(report).rawRows).toEqual([row])
  expect(report.source.text).toBe(input)
  expect(report.source.original).toEqual(JSON.parse(input))
  expect(Object.isFrozen(record?.original)).toBe(true)
  expect(record?.source).toMatchObject({ datasetId: 'release-fixture', filingId: 'R-१', pointer: '/filings/0' })
  expect(record?.money.revenue).toMatchObject({ originalNumber: '1.2300E+1', paise: 123000000 })
  expect(record?.money.profit).toMatchObject({ originalNumber: '-0e+400', paise: 0 })
  const raw = record?.original as { extra: { nested: { name: string }[] } }
  expect(Object.isFrozen(raw.extra.nested[0])).toBe(true)
  expect(() => { raw.extra.nested[0]!.name = 'changed' }).toThrow()
})

it('rejects a repeated escaped key inside unused nested metadata', () => {
  const input = String.raw`{"company":"X","filings":[{"extra":[{"k":0,"\u006b":1}]}]}`
  const result = processDataset(input)
  expect(result).toMatchObject({ ok: false, originalText: input, issues: [{ code: 'duplicate-json-key' }] })
})

it('handles a very long decimal with internal zeroes without rounding away its sub-paise tail', () => {
  const zeroes = '0'.repeat(250_000)
  const row = (revenue: string) => `{"id":"R1","form":"Accounts","filed":"2025-07-09","financial_year":"2024-25","unit":"rupees","revenue":${revenue},"profit":0}`
  const usable = read(`{"company":"X","filings":[${row(`1.${zeroes}`)}]}`)
  expect(usable.observations[0]?.revenue?.paise).toBe(100)
  const unusable = read(`{"company":"X","filings":[${row(`1.${zeroes}1`)}]}`)
  expect(unusable.observations[0]?.revenue).toBeNull()
  expect(unusable.issues).toContainEqual(expect.objectContaining({ code: 'invalid-money', field: 'revenue' }))
})

it('limits financial-period evidence for a conflicting ID spanning many years', () => {
  const length = 2_000
  const filings = Array.from({ length }, (_, index) => ({
    id: 'CONFLICT',
    form: 'Accounts',
    filed: '2025-07-09',
    financial_year: financialYear(1800 + index).label,
    unit: 'rupees',
    revenue: 1,
    profit: 0,
  }))
  const report = read(JSON.stringify({ company: 'X', filings }))
  expect(report.observations).toHaveLength(length)
  expect(report.issues.find(({ code }) => code === 'conflicting-id')?.sources).toHaveLength(length)
  expect(report.observations.every((row, index) =>
    row.status === 'unresolved' && row.sources.length === 1 && row.sources[0]?.index === index)).toBe(true)
  expect(report.comparisons.at(-1)?.profitChange.sources.map(({ index }) => index)).toEqual([1998, 1999])
})

it('retains exact profit changes across the full safe-paise range', () => {
  const input = `{"company":"X","filings":[
    {"id":"A","form":"Accounts","filed":"2024-07-09","financial_year":"2023-24","unit":"rupees","revenue":0,"profit":-90071992547409.91},
    {"id":"B","form":"Accounts","filed":"2025-07-09","financial_year":"2024-25","unit":"rupees","revenue":1,"profit":90071992547409.91}
  ]}`
  const report = read(input)
  expect(report.comparisons[1]?.revenueGrowthPercent).toMatchObject({ status: 'unavailable', reason: 'nonpositive-prior-revenue' })
  expect(report.comparisons[1]?.profitChange).toMatchObject({
    status: 'available',
    value: { paise: 18014398509481982n, transition: 'loss-to-profit' },
  })
})

it('restores original-source immutability after a structured-cloned local import', async () => {
  const raw = '{"id":"LOCAL","form":"Accounts","filed":"2025-07-09","financial_year":"2024-25","unit":"rupees","revenue":1e2,"profit":0}'
  const text = `{"company":"X","filings":[${raw}]}`
  const outcome = await prepareImport({ file: new File([text], 'local.json'), datasetId: 'local-1' })
  if (!outcome.ok) throw new Error(outcome.message)
  const { report, details } = structuredClone(outcome)
  freezeDatasetSource(report.source)
  const source = report.source.original as { filings: object[] }
  expect(source.filings[0]).toBe(report.records[0]?.original)
  expect(Object.isFrozen(source.filings[0])).toBe(true)
  expect(Object.isFrozen(source.filings)).toBe(true)
  expect(details.rawRows).toEqual([raw])
  expect(report.records[0]?.money.revenue?.originalNumber).toBe('1e2')
})

it('rejects damaged UTF-8 without replacing source characters', async () => {
  const file = new File([new Uint8Array([0xc3, 0x28])], 'damaged.json')
  await expect(prepareImport({ file, datasetId: 'local-damaged' })).resolves.toMatchObject({
    ok: false, message: expect.stringContaining('UTF-8'),
  })
})
