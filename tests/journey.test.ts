import { expect, it } from 'vitest'
import demo from '../filings.json?raw'
import { journeyCategories, journeyMilestones, journeySourceCounts } from '../src/app/journey'
import { processDataset } from '../src/domain/report'

const bundled = processDataset(demo, 'bundled')
if (!bundled.ok) throw new Error('Expected the bundled report')
const { report } = bundled

it('counts original rows and derives the distinct milestone counts', () => {
  expect(journeySourceCounts(report)).toEqual({ all: 19, financials: 10, ownership: 4, leadership: 3, loans: 2 })
  expect(journeyCategories.map(({ id }) => journeyMilestones(report.timeline, id, '', 'oldest').length))
    .toEqual([13, 8, 4, 2, 2])
  const milestones = journeyMilestones(report.timeline, 'all', '', 'oldest')
  const sourceIndices = milestones.flatMap(({ events }) => events.flatMap(({ sources }) => sources.map(({ index }) => index)))
  expect(sourceIndices.toSorted((a, b) => a - b)).toEqual(report.records.map(({ source }) => source.index))
})

it('applies each category before grouping related financial-year filings', () => {
  const year = (category: 'all' | 'financials' | 'ownership') =>
    journeyMilestones(report.timeline, category, '', 'oldest').find(({ key }) => key === 'fy-2016-17')
  expect(year('all')?.events.map(({ form }) => form)).toEqual(['Accounts', 'Annual return'])
  expect(year('financials')?.events.map(({ form }) => form)).toEqual(['Accounts'])
  expect(year('ownership')?.events.map(({ form }) => form)).toEqual(['Annual return'])
  expect(year('ownership')?.date).toBe('2017-11-26')
})

it('finds filing IDs, types, directors and lenders and keeps revisions on their own filed dates', () => {
  const search = (query: string) => journeyMilestones(report.timeline, 'all', query, 'oldest')
  expect(search(' s1081 ')[0]?.events[0]?.sources.map(({ index }) => index)).toEqual([6, 7])
  expect(search('annual return')).toHaveLength(3)
  expect(search('meera joshi')[0]?.title).toBe('Incorporation')
  expect(search('farah khan')[0]?.title).toBe('Director joined')
  expect(search('sample bank').map(({ title }) => title)).toEqual(['Loan repaid', 'Loan registered'])
  expect(search('accounts').find(({ key }) => key === 'fy-2021-22')?.events.map(({ filed }) => filed.iso))
    .toEqual(['2022-10-27', '2022-12-15'])
  expect(journeyMilestones(report.timeline, 'all', '', 'newest').map(({ key }) => key))
    .toEqual(search('').map(({ key }) => key).reverse())
})

it('derives upload counts from raw rows even when a row cannot be dated or grouped', () => {
  const result = processDataset(JSON.stringify({ company: 'Local example', filings: [
    { id: 'A', form: 'Annual return', financial_year: '2024-25', filed: '2026-01-07', shareholders: 1 },
    { id: 'B', form: 'Annual return', financial_year: '2024-25', filed: 'unknown', shareholders: 2 },
    { id: 'C', form: 'Unknown filing', filed: '2026-01-07' },
  ] }), 'upload')
  if (!result.ok) throw new Error('Expected usable upload')
  expect(journeySourceCounts(result.report)).toEqual({ all: 3, financials: 0, ownership: 2, leadership: 0, loans: 0 })
  expect(journeyMilestones(result.report.timeline, 'ownership', 'A', 'oldest')).toHaveLength(1)
  expect(journeyMilestones(result.report.timeline, 'financials', '', 'newest')).toEqual([])
})
