import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

const accounts = {
  id: 'L100', form: 'Accounts', filed: '2026-01-07', financial_year: '2024-25',
  unit: 'rupees', revenue: 220000, profit: 23000,
}
const sampleName = 'Tarangini Packaging Private Limited'

function upload(page: Page, name: string, raw: string) {
  return page.getByLabel('Choose JSON file').setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(raw),
  })
}

test('valid local upload updates the report and reset restores the sample', async ({ page }) => {
  await page.goto('/')
  const lens = page.locator('#lens')
  const playground = page.locator('#dataset')
  await upload(page, 'clean.json', JSON.stringify({ company: 'Local Example Private Limited', filings: [accounts] }))
  await expect(page.getByRole('heading', { name: 'Local Example Private Limited', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Active dataset: clean.json' })).toBeVisible()
  await expect(playground.getByText('Loaded clean.json.')).toBeVisible()
  await expect(page.locator('.kpi-card').filter({ hasText: 'Reported revenue' })).toContainText('₹2.2 L')
  await expect(page.locator('#journey')).toContainText('7 Jan 2026')
  await expect(page.locator('#journey')).toContainText('FY 2024-25')
  await expect(lens.getByLabel('Raw source filing JSON')).toContainText('"id":"L100"')
  await expect(page.locator('#integrity')).toContainText('The pipeline recorded no audit issues.')
  await playground.getByRole('button', { name: 'Reset to original sample' }).click()
  await expect(page.getByRole('heading', { name: sampleName, exact: true })).toBeVisible()
  await expect(playground.getByText('Original sample restored.')).toBeVisible()
  await expect(lens.getByRole('status')).toContainText('19 of 19 source rows')
})

test('parse, envelope, byte and row limit failures retain the active local report', async ({ page }) => {
  await page.goto('/')
  const playground = page.locator('#dataset')
  await upload(page, 'active.json', JSON.stringify({ company: 'Retained Company', filings: [accounts] }))
  await expect(playground.getByText('Loaded active.json.')).toBeVisible()
  const cases = [
    { file: 'malformed.json', text: '{"company":', reason: 'Invalid JSON.' },
    { file: 'envelope.json', text: '{"company":"Wrong","filings":{}}', reason: 'Invalid dataset structure.' },
    { file: 'oversize.json', text: ' '.repeat(5 * 1024 * 1024 + 1), reason: '5 MiB size limit' },
    { file: 'too-many.json', text: JSON.stringify({ company: 'Too many', filings: Array(10_001).fill(null) }), reason: '10,000 filing row limit' },
  ]
  for (const { file, text, reason } of cases) {
    await upload(page, file, text)
    await expect(playground.getByRole('status')).toContainText(reason)
    await expect(playground.getByRole('status')).toContainText('The active dataset is still active.json.')
    await expect(page.getByRole('heading', { name: 'Retained Company', exact: true })).toBeVisible()
  }
})

test('empty and partial datasets have distinct usable states and preserve source rows', async ({ page }) => {
  await page.goto('/')
  const playground = page.locator('#dataset')
  await upload(page, 'empty.json', '{"company":"Empty Example","filings":[]}')
  await expect(page.getByRole('heading', { name: 'Empty Example', exact: true })).toBeVisible()
  await expect(playground.getByRole('status')).toContainText('Empty dataset.')
  await expect(page.locator('#lens')).toContainText('This dataset has no filing rows to inspect.')

  await upload(page, 'partial.json', JSON.stringify({ company: 'Partial Example', filings: [
    { ...accounts, extra_estimate: 9999 },
    { id: 'L101', form: 'Custom form', proprietary_value: 200 },
    { ...accounts, id: 'L102', financial_year: '2025-26', unit: 'unknown' },
  ] }))
  await expect(page.getByRole('heading', { name: 'Partial Example', exact: true })).toBeVisible()
  await expect(playground.getByRole('status')).toContainText('Partial dataset.')
  await expect(playground.getByRole('status')).toContainText('Uninterpreted fields.')
  await expect(page.locator('.kpi-card').filter({ hasText: 'Reported revenue' })).toContainText('₹2.2 L')
  await expect(page.locator('#integrity')).toContainText('Unsupported monetary unit')
  await expect(page.locator('#integrity')).toContainText('Unfamiliar form')
  await page.locator('#lens').getByRole('searchbox').fill('custom form')
  await expect(page.locator('#lens').getByRole('status')).toContainText('1 of 3 source rows')
  await expect(page.getByLabel('Raw source filing JSON')).toContainText('proprietary_value')
})

test('Data Lens searches, paginates, and opens evidence at 320px', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/')
  const lens = page.locator('#lens')
  await lens.getByRole('searchbox').fill('s1081')
  await expect(lens.getByRole('status')).toContainText('2 of 19 source rows')
  await expect(lens.getByLabel('Raw source filing JSON')).toContainText('29/10/2019')
  await lens.getByRole('button', { name: 'S1081 Accounts · row 8' }).click()
  await expect(lens.getByLabel('Raw source filing JSON')).toContainText('2019-10-29')
  await expect(lens.getByText('Equivalent source copies', { exact: true })).toBeVisible()
  const evidence = lens.getByRole('button', { name: 'Open evidence for S1081 (/filings/7)', exact: true })
  await evidence.click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByLabel('Original filing record JSON')).toContainText('2019-10-29')
  await page.keyboard.press('Escape')
  await expect(evidence).toBeFocused()

  const filings = Array.from({ length: 65 }, (_, index) => ({
    id: `DL-${String(index + 1).padStart(3, '0')}`,
    form: 'Director joined', filed: '2024-06-07', financial_year: null,
    name: 'Same-day director', future_text: 'x'.repeat(160),
  }))
  await upload(page, 'long.json', JSON.stringify({ company: 'Long Example', filings }))
  await expect(lens.getByRole('status')).toContainText('65 of 65 source rows')
  await expect(lens.getByRole('list', { name: 'Matching filing rows' }).getByRole('listitem')).toHaveCount(8)
  await lens.getByRole('button', { name: 'Next source page' }).click()
  await expect(lens.getByText('Page 2 of 9')).toBeVisible()
  await expect(lens.getByLabel('Raw source filing JSON')).toContainText('DL-009')
  await expect(page.locator('#journey .journey-event')).toHaveCount(24)
  await lens.getByRole('searchbox').fill('does not exist')
  await expect(lens.getByText('No source rows match this search.')).toBeVisible()
  await lens.getByRole('searchbox').fill('director joined')
  await expect(lens.getByText('Page 1 of 9')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await lens.screenshot({ path: info.outputPath('mobile-data-lens.png') })
})

test('print button opens native printing and the brief keeps financial cautions and source references', async ({ page, browserName }, info) => {
  await page.goto('/')
  await page.evaluate(() => { window.print = () => document.body.setAttribute('data-print-requested', 'true') })
  await page.getByRole('button', { name: 'Print business brief' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-print-requested', 'true')
  const brief = page.locator('.business-brief')
  await expect(brief).toBeHidden()
  await page.getByText('Exact values and year-over-year comparisons').click()
  const latestScreenRow = page.locator('#financials').getByRole('row', { name: /^2024-25/ })
  const [screenRevenue, screenProfit] = (await latestScreenRow.getByRole('cell').allTextContents())
  await page.emulateMedia({ media: 'print' })
  await expect(brief.getByRole('heading', { name: sampleName })).toBeVisible()
  await expect(brief.getByText('Fictional sample dataset.', { exact: false })).toBeVisible()
  await expect(brief.getByRole('row', { name: /FY 2023-24/ })).toContainText('S1239 (/filings/17)')
  await expect(brief.getByRole('row', { name: /FY 2020-21/ })).toContainText('Accounts missing')
  const latestPrintRow = brief.getByRole('row', { name: /^FY 2024-25/ })
  await expect(latestPrintRow.getByRole('cell').nth(0)).toHaveText(screenRevenue!)
  await expect(latestPrintRow.getByRole('cell').nth(1)).toHaveText(screenProfit!)
  await expect(brief.getByRole('heading', { name: 'Major company events' })).toBeVisible()
  await expect(brief.getByText('Comparisons involving this year are withheld.', { exact: false })).toBeVisible()
  await expect(page.locator('.screen-report')).toBeHidden()
  if (browserName === 'chromium') {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await page.pdf({ path: info.outputPath('filesure-business-brief.pdf'), preferCSSPageSize: true })
  }
  await page.setViewportSize({ width: 794, height: 1123 })
  await brief.screenshot({ path: info.outputPath('print-layout.png') })
})
