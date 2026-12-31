import { describe, expect, it } from 'vitest'
import demo from '../filings.json?raw'
import { formatPaise } from '../src/domain/financials'
import { filingDate, parseFinancialYear } from '../src/domain/normalize'
import { MAX_DATASET_BYTES, MAX_DATASET_ROWS, processDataset } from '../src/domain/report'

function report(text: string) {
  const result = processDataset(text, 'test-dataset')
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result.report
}

function dataset(...filings: unknown[]) {
  return JSON.stringify({ company: 'Test Company', filings })
}

function accounts(id: string, year = '2021-22', overrides: Record<string, unknown> = {}) {
  return { id, form: 'Accounts', financial_year: year, filed: '2022-10-27', unit: 'rupees', revenue: 100, profit: 10, ...overrides }
}

const bundled = report(demo)

describe('bundled source', () => {
  it('preserves the exact source text and all 19 immutable rows', () => {
    expect(bundled.source.text).toBe(demo)
    expect(bundled.source.original).toEqual(JSON.parse(demo))
    expect(bundled.records).toHaveLength(19)
    expect(new Set(bundled.records.map((row) => row.source.filingId)).size).toBe(18)
    expect(Object.isFrozen(bundled.source.original)).toBe(true)
    expect(Object.isFrozen(bundled.records[0]?.original)).toBe(true)
    const incorporation = JSON.parse(demo).filings[0]
    const original = bundled.records[0]?.original as typeof incorporation
    expect(Object.isFrozen(original.directors)).toBe(true)
    expect(() => { original.capital_inr = 0 }).toThrow()
  })

  it('assigns one 2018-19 observation and one event to both S1081 rows', () => {
    const row = bundled.observations.find(({ fy }) => fy.label === '2018-19')
    expect(row?.selected?.pointer).toBe('/filings/7')
    expect(row?.sources.map(({ pointer }) => pointer)).toEqual(['/filings/6', '/filings/7'])
    const day = bundled.timeline.find(({ date }) => date === '2019-10-29')
    expect(day?.events).toHaveLength(1)
    expect(day?.events[0]?.sources).toHaveLength(2)
    expect(bundled.records[6]?.original).toHaveProperty('filed', '29/10/2019')
  })

  it('selects S1171 and keeps S1166 in decisions, source rows, and the timeline', () => {
    expect(bundled.observations).toHaveLength(8)
    const row = bundled.observations.find(({ fy }) => fy.label === '2021-22')
    expect(row?.selected?.filingId).toBe('S1171')
    expect(row?.revenue?.paise).toBe(4_129_000_000)
    expect(row?.profit?.paise).toBe(298_000_000)
    expect(bundled.decisions).toContainEqual(expect.objectContaining({
      kind: 'superseded',
      selected: expect.objectContaining({ filingId: 'S1171' }),
      sources: expect.arrayContaining([expect.objectContaining({ filingId: 'S1166' })]),
    }))
    expect(bundled.timeline.flatMap(({ events }) => events).some((event) =>
      event.record.source.filingId === 'S1166')).toBe(true)
  })

  it('makes FY 2020-21 a traceable gap and withholds comparisons across it', () => {
    expect(bundled.gaps).toEqual([expect.objectContaining({
      first: { label: '2020-21', startYear: 2020 }, last: { label: '2020-21', startYear: 2020 },
    })])
    expect(bundled.observations.some(({ fy }) => fy.label === '2020-21')).toBe(false)
    const comparison = bundled.comparisons.find(({ fy }) => fy.label === '2021-22')
    expect(comparison?.revenueGrowthPercent).toMatchObject({ status: 'unavailable', reason: 'missing-prior-year' })
    expect(comparison?.profitChange).toMatchObject({ status: 'unavailable', reason: 'missing-prior-year' })
    expect(bundled.gaps[0]?.sources.map((ref) => ref.filingId)).toEqual(['S1129', 'S1166', 'S1171'])
  })

  it('converts crore declarations, and calculates FY 2022-23 growth using revised accounts', () => {
    const row = bundled.observations.find(({ fy }) => fy.label === '2022-23')
    expect(row?.revenue).toMatchObject({ paise: 6_380_000_000, originalNumber: '6.38', originalUnit: 'crores' })
    expect(row?.profit?.paise).toBe(540_000_000)
    const comparison = bundled.comparisons.find(({ fy }) => fy.label === '2022-23')
    const growth = comparison?.revenueGrowthPercent
    expect(growth?.status).toBe('available')
    if (growth?.status !== 'available') throw new Error('Expected growth')
    expect(growth.value).toBeCloseTo(54.5168)
    expect(growth.sources.map((ref) => ref.filingId)).toEqual(['S1171', 'S1204'])
  })

  it('keeps S1239 literal, cautions, and blocks both affected YoY comparisons', () => {
    const row = bundled.observations.find(({ fy }) => fy.label === '2023-24')
    expect(row?.revenue).toMatchObject({ paise: 89_100_000, originalUnit: 'lakhs', originalNumber: '8.91' })
    expect(row?.profit?.paise).toBe(7_700_000)
    expect(row?.cautions[0]).toMatchObject({ code: 'revenue-outlier', severity: 'caution' })
    expect(row?.cautions[0]?.sources.map(({ filingId }) => filingId)).toEqual(['S1204', 'S1239', 'S1266'])
    for (const year of ['2023-24', '2024-25']) {
      const comparison = bundled.comparisons.find(({ fy }) => fy.label === year)
      expect(comparison?.revenueGrowthPercent).toMatchObject({ status: 'unavailable', reason: 'flagged-year' })
      expect(comparison?.profitChange).toMatchObject({ status: 'unavailable', reason: 'flagged-year' })
    }
    expect(bundled.latest?.selected?.filingId).toBe('S1266')
    expect(bundled.margin).toMatchObject({ status: 'available', value: expect.closeTo(9.0966) })
  })

  it('orders by filed date, groups same-day events, and preserves the loan conflict', () => {
    const dates = bundled.timeline.map(({ date }) => date)
    expect(dates).toEqual(dates.toSorted())
    const day = bundled.timeline.find(({ date }) => date === '2020-12-02')
    expect(day?.events.map(({ record }) => record.source.filingId)).toEqual(['S1130', 'S1131'])
    const account = bundled.timeline.find(({ date }) => date === '2021-01-12')?.events[0]
    expect(account?.fy?.label).toBe('2019-20')
    expect(dates.indexOf('2019-06-30')).toBeLessThan(dates.indexOf('2020-01-20'))
    const loan = bundled.issues.find(({ code }) => code === 'loan-date-conflict')
    expect(loan?.sources.map(({ filingId }) => filingId)).toEqual(['S1190', 'S1102'])
    expect(bundled.records[8]?.money.amount_inr?.paise).toBe(1_200_000_000)
  })

  it('generates the same evidenced claims on repeat runs', () => {
    expect(report(demo).story).toEqual(bundled.story)
    expect(bundled.story.some(({ kind }) => kind === 'calculation')).toBe(true)
    for (const claim of bundled.story) {
      expect(claim.sources.length).toBeGreaterThan(0)
      for (const source of claim.sources) {
        expect(source).toEqual(bundled.records[source.index]?.source)
      }
    }
  })
})

describe('import validation and precision', () => {
  it.each(['', '{"filings":', '[NaN]'])('rejects malformed JSON %j', (text) => {
    expect(processDataset(text)).toMatchObject({ ok: false, originalText: text, issues: [{ code: 'invalid-json' }] })
  })

  it.each(['null', '[]', '{"company":"  ","filings":[]}', '{"company":"X","filings":{}}'])(
    'rejects invalid envelopes %j', (text) => {
      expect(processDataset(text)).toMatchObject({ ok: false, issues: expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-envelope' }),
      ]) })
    },
  )

  it('distinguishes an empty dataset from unusable rows', () => {
    expect(report(dataset()).status).toBe('empty')
    const partial = report(dataset(null, { id: 'U', form: 'Unfamiliar', extra: 1 }))
    expect(partial.status).toBe('partial')
    expect(partial.latest).toBeNull()
    expect(partial.story).toEqual([])
    expect(partial.records.map(({ original }) => original)).toEqual([null, { id: 'U', form: 'Unfamiliar', extra: 1 }])
    expect(partial.issues.map(({ code }) => code)).toEqual(['invalid-row', 'unknown-form'])
    expect(partial.issues[0]?.sources[0]).toMatchObject({ filingId: null, pointer: '/filings/0' })
  })

  it('rejects repeated object properties including escaped spellings', () => {
    const text = dataset(accounts('A')).replace('"revenue":100', '"revenue":100,"reven\\u0075e":200')
    expect(processDataset(text)).toMatchObject({
      ok: false, originalText: text, issues: [{ code: 'duplicate-json-key', message: expect.stringContaining('"revenue"') }],
    })
    expect(report(dataset(accounts('A'), accounts('B', '2022-23'))).records).toHaveLength(2)
  })

  it('salvages a valid FY with a bad date and omits that filing from dated events', () => {
    const partial = report(dataset(accounts('A', '2021-22', { filed: '2022-02-31' }), null))
    expect(partial.status).toBe('partial')
    expect(partial.latest?.selected?.filingId).toBe('A')
    expect(partial.timeline).toEqual([])
    expect(partial.issues).toContainEqual(expect.objectContaining({ code: 'invalid-date', field: 'filed' }))
  })

  it('places a valid date on the timeline without inventing an FY', () => {
    const partial = report(dataset(accounts('A', '2021-23')))
    expect(partial.observations).toEqual([])
    expect(partial.timeline[0]?.events[0]?.fy).toBeNull()
    expect(partial.issues[0]?.code).toBe('invalid-fy')
    expect(parseFinancialYear('1999-00')).toEqual({ label: '1999-00', startYear: 1999 })
  })

  it.each(['1900-02-29', '2022-02-31', '2021-00-20', '29/02/2021', '29/02/2020\n', '02/13/2021'])(
    'rejects invalid calendar date %j', (date) => expect(filingDate(date)).toBeNull(),
  )

  it('normalizes a valid leap day in either supported format', () => {
    expect(filingDate('29/02/2020')).toEqual({ iso: '2020-02-29', format: 'day-first' })
    expect(filingDate('2020-02-29')).toEqual({ iso: '2020-02-29', format: 'iso' })
  })

  it('uses exact decimal tokens including exponent syntax and rejects sub-paise precision', () => {
    const text = dataset(accounts('A', '2021-22', { revenue: 100, profit: 10, note: '100 and "10"' }))
      .replace('"revenue":100', '"revenue":9.007199254740991e13')
      .replace('"profit":10', '"profit":1.0000000000000000001')
    const result = report(text)
    expect(result.latest?.revenue).toMatchObject({ originalNumber: '9.007199254740991e13', paise: Number.MAX_SAFE_INTEGER })
    expect(result.latest?.profit).toBeNull()
    expect(result.issues[0]).toMatchObject({ code: 'invalid-money', field: 'profit' })
    expect(formatPaise(Number.MAX_SAFE_INTEGER)).toBe('₹9,00,71,99,25,47,409.91')
    expect(result.records[0]?.validated?.note).toBe('100 and "10"')
  })

  it('keeps a large escaped string intact while reading adjacent number tokens', () => {
    const note = 'Quote: " slash: \\ newline:\n and number 0.1 '.repeat(24_000)
    const result = report(dataset(accounts('A', '2021-22', { revenue: 0.01, note })))
    expect(result.records[0]?.validated?.note).toBe(note)
    expect(result.latest?.revenue).toMatchObject({ paise: 1, originalNumber: '0.01' })
  })

  it.each(['90071992547409.92', '1e9999', '1e-9999', '"38"'])('rejects unsupported money %s', (token) => {
    const result = report(dataset(accounts('A')).replace('"revenue":100', `"revenue":${token}`))
    expect(result.latest?.revenue).toBeNull()
    expect(result.issues[0]).toMatchObject({ code: 'invalid-money', field: 'revenue' })
  })

  it('retains unknown original units and leaves both amounts unavailable', () => {
    const result = report(dataset(accounts('A', '2021-22', { unit: 'thousands' })))
    expect(result.records[0]?.original).toHaveProperty('unit', 'thousands')
    expect(result.observations[0]).toMatchObject({ revenue: null, profit: null })
    expect(result.issues[0]).toMatchObject({ code: 'invalid-unit', field: 'unit' })
  })

  it('enforces the byte limit including multi-byte input', () => {
    const text = '₹'.repeat(Math.ceil(MAX_DATASET_BYTES / 3) + 1)
    expect(processDataset(text)).toMatchObject({ ok: false, issues: [{ code: 'file-limit' }] })
  })

  it('rejects the row above the limit and accepts a valid dataset at the limit', () => {
    const rows = Array.from({ length: MAX_DATASET_ROWS }, (_, index) => ({
      id: `D${index}`, form: 'Director joined', filed: '2021-05-01', financial_year: null, name: 'Director',
    }))
    const result = report(dataset(...rows))
    expect(result.status).toBe('ready')
    expect(result.timeline[0]?.events).toHaveLength(MAX_DATASET_ROWS)
    expect(result.observations).toEqual([])
    expect(processDataset(dataset(...rows, rows[0]))).toMatchObject({ ok: false, issues: [{ code: 'row-limit' }] })
  })
})

describe('ambiguous records and comparison boundaries', () => {
  it('deduplicates exact amounts with different decimal spellings', () => {
    const row = accounts('A')
    const result = report(dataset(row, row).replace('"revenue":100', '"revenue":1.00e2'))
    expect(result.issues[0]?.code).toBe('equivalent-duplicate')
    expect(result.observations[0]?.sources).toHaveLength(2)
    expect(result.latest?.revenue?.paise).toBe(10_000)
  })

  it('withholds an ID shared by conflicting rows and shows the individual filings', () => {
    const result = report(dataset(accounts('A'), accounts('A', '2021-22', { revenue: 101 })))
    expect(result.observations[0]?.status).toBe('unresolved')
    expect(result.timeline[0]?.events).toHaveLength(2)
    expect(result.issues.map(({ code }) => code)).toEqual(['conflicting-id', 'ambiguous-accounts'])
  })

  it('does not suppress an unknown-field conflict on a repeated ID', () => {
    const result = report(dataset(
      accounts('A', '2021-22', { extra: ['one'] }),
      accounts('A', '2021-22', { extra: ['two'] }),
    ))
    expect(result.issues[0]?.code).toBe('conflicting-id')
  })

  it.each([
    { filed: '2022-12-01' },
    { filed: '2022-10-27', note: 'Revised' },
    { filed: '2022-10-26', note: 'Revised' },
    { filed: 'unusable', note: 'Revised' },
    { filed: '2022-12-01', note: 'Revised', unit: 'unknown' },
  ])('requires an explicit, valid later revision %j', (override) => {
    const result = report(dataset(accounts('A'), accounts('B', '2021-22', override)))
    expect(result.observations[0]?.status).toBe('unresolved')
    expect(result.observations[0]?.revenue).toBeNull()
    expect(result.issues).toContainEqual(expect.objectContaining({ code: 'ambiguous-accounts' }))
  })

  it('withholds selection with multiple revised candidates or an invalid competing source row', () => {
    const original = accounts('A')
    const revision = accounts('B', '2021-22', { note: 'Revised', filed: '2022-12-01' })
    const revision2 = accounts('C', '2021-22', { note: 'Revised', filed: '2022-12-31' })
    expect(report(dataset(original, revision, revision2)).observations[0]?.status).toBe('unresolved')
    expect(report(dataset({ ...original, id: null }, revision)).observations[0]?.status).toBe('unresolved')
    expect(report(dataset(revision, original)).observations[0]?.selected?.filingId).toBe('B')
  })

  it('calculates zero current revenue against a positive base and profit sign change', () => {
    const result = report(dataset(
      accounts('A', '2021-22', { profit: -4 }),
      accounts('B', '2022-23', { revenue: 0, profit: 2 }),
    ))
    expect(result.comparisons[1]?.revenueGrowthPercent).toMatchObject({ status: 'available', value: -100 })
    expect(result.comparisons[1]?.profitChange).toMatchObject({
      status: 'available', value: { paise: 600n, transition: 'loss-to-profit' },
    })
    expect(result.margin).toMatchObject({ status: 'unavailable', reason: 'nonpositive-revenue' })
  })

  it.each([0, -100])('withholds YoY percentages with prior revenue %s', (revenue) => {
    const result = report(dataset(accounts('A', '2021-22', { revenue }), accounts('B', '2022-23')))
    expect(result.comparisons[1]?.revenueGrowthPercent).toMatchObject({
      status: 'unavailable', reason: 'nonpositive-prior-revenue',
    })
    expect(result.comparisons[1]?.profitChange).toMatchObject({ status: 'available' })
  })

  it('flags at the exact threshold, requires adjacent usable years, and ignores zero lows', () => {
    const prior = accounts('A')
    const next = accounts('C', '2023-24')
    const middle = (revenue: number) => accounts('B', '2022-23', { revenue })
    const hasOutlier = (...rows: unknown[]) => report(dataset(...rows)).issues.some(({ code }) => code === 'revenue-outlier')
    expect(hasOutlier(prior, middle(20), next)).toBe(true)
    expect(hasOutlier(prior, middle(20.01), next)).toBe(false)
    expect(hasOutlier(prior, middle(0), next)).toBe(false)
    expect(hasOutlier(prior, middle(1), { ...next, financial_year: '2024-25' })).toBe(false)
    expect(hasOutlier(prior, middle(1), { ...next, unit: 'unknown' })).toBe(false)
  })

  it('represents sparse year spans as one gap range and keeps the comparison unavailable', () => {
    const result = report(dataset(accounts('A', '1900-01'), accounts('B', '9998-99')))
    expect(result.observations).toHaveLength(2)
    expect(result.gaps).toHaveLength(1)
    expect(result.gaps[0]).toMatchObject({ first: { label: '1901-02' }, last: { label: '9997-98' } })
    expect(result.comparisons[1]?.profitChange).toMatchObject({ status: 'unavailable', reason: 'missing-prior-year' })
  })

  it('does not link loans on the amount alone or claim a conflict on the same day', () => {
    const repayment = { form: 'Loan repaid', filed: '2021-03-20', financial_year: null, lender: 'Bank', amount_inr: 200 }
    const registration = { ...repayment, id: 'R', form: 'Loan registered' }
    const result = report(dataset(
      { ...repayment, id: 'P' }, registration,
      { ...registration, id: 'S', filed: '2021-03-21', lender: 'Another bank' },
    ))
    expect(result.issues.some(({ code }) => code === 'loan-date-conflict')).toBe(false)
  })
})
