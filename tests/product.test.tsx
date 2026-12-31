import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import demo from '../filings.json?raw'
import { BusinessBrief } from '../src/app/BusinessBrief'
import { pageOf } from '../src/app/Pagination'
import { createReportDetails, filterSourceRows, sourceRowText } from '../src/app/reportDetails'
import { processDataset } from '../src/domain/report'

const sample = processDataset(demo, 'sample')
if (!sample.ok) throw new Error('Expected the bundled sample to process')

it('preserves exact source row tokens, escaped keys, and nested structures', () => {
  const text = String.raw`{"note":"filings","other":{"filings":[0]},"fil\u0069ngs":[ null, {"id":"X","note":"a, \"b\" ]","values":[1,2],"money":1.2300e2}, [0,{"inside":true}] ],"company":"X"}`
  expect(sourceRowText(text)).toEqual([
    'null',
    String.raw`{"id":"X","note":"a, \"b\" ]","values":[1,2],"money":1.2300e2}`,
    '[0,{"inside":true}]',
  ])
  expect(sourceRowText('{"company":"X","filings":[]}')).toEqual([])
})

it('indexes both duplicate copies, the selected revision and its superseded source', () => {
  const details = createReportDetails(sample.report)
  expect(details.rawRows).toHaveLength(19)
  expect(details.rawRows[6]).toContain('29/10/2019')
  expect(details.rawRows[7]).toContain('2019-10-29')
  expect(details.decisions.get(12)?.map(({ kind }) => kind)).toContain('superseded')
  expect(details.decisions.get(13)?.map(({ kind }) => kind)).toContain('selected')
  expect(details.issues.get(17)?.map(({ code }) => code)).toContain('revenue-outlier')
})

it('reports extra fields descriptively without promoting them to normalized fields', () => {
  const result = processDataset('{"company":"X","reference":"local","filings":[{"id":"A","form":"Accounts","financial_year":"2024-25","filed":"2025-01-01","unit":"rupees","revenue":42,"profit":1,"estimate":999}]}')
  expect(result.ok).toBe(true)
  if (!result.ok) return
  const details = createReportDetails(result.report)
  expect(details.extraEnvelopeFields).toEqual(['reference'])
  expect(details.extraFields.get(0)).toEqual(['estimate'])
  expect(result.report.observations[0]?.revenue?.paise).toBe(4200)
})

it('searches by ID and original form case-insensitively without merging copies', () => {
  expect(filterSourceRows(sample.report.records, ' s1081 ').map(({ source }) => source.index)).toEqual([6, 7])
  expect(filterSourceRows(sample.report.records, 'accounts')).toHaveLength(10)
  expect(filterSourceRows(sample.report.records, 'missing search')).toEqual([])
})

it('keeps each page bounded and clamps requests for empty or shrinking lists', () => {
  const records = Array.from({ length: 35 }, (_, index) => index)
  expect(pageOf(records, 1, 8)).toMatchObject({ start: 8, pages: 5, items: [8, 9, 10, 11, 12, 13, 14, 15] })
  expect(pageOf(records, 999, 8)).toMatchObject({ start: 32, pages: 5, items: [32, 33, 34] })
  expect(pageOf([], 999, 8)).toEqual({ page: 0, pages: 1, items: [], start: 0 })
})

it('renders a brief with exact normalized values, dates, gaps, cautions and references', () => {
  const print = renderToStaticMarkup(<BusinessBrief active={{ report: sample.report, name: 'Original sample', sample: true }} />)
  expect(print).toContain('Fictional sample dataset')
  expect(print).toContain('₹11,24,60,000')
  expect(print).toContain('FY 2020-21')
  expect(print).toContain('S1171 (/filings/13)')
  expect(print).toContain('S1239 (/filings/17)')
  expect(print).toContain('Filed 11 Jul 2016')
  expect(print).toContain('Comparisons involving this year are withheld.')
})
