import { Buffer } from 'node:buffer'
import { expect, test } from '@playwright/test'

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`${width}px report fits and exact values are available without hovering`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.getByRole('navigation', { name: 'Company report' }).getByRole('link')).toHaveCount(6)
    await expect(page.getByRole('heading', { name: 'Tarangini Packaging Private Limited', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Inspect FY 2023-24:.*caution/ })).toBeVisible()
    await page.screenshot({ path: info.outputPath(`viewport-${width}.png`) })
    await page.getByText('Exact values and year-over-year comparisons').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('table')).toBeVisible()
    await expect(page.getByRole('row', { name: /^FY 2020-21/ })).toContainText('Accounts missing')
    await expect(page.getByRole('row', { name: /^2023-24/ })).toContainText('₹8,91,000')
    await expect.poll(() => page.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ))).toBe(0)
  })
}

test('keyboard focus stays in evidence and returns to the opener after Escape', async ({ page }) => {
  await page.goto('/')
  const source = page.locator('.kpi-card').first().getByRole('button', { name: 'Inspect S1266 (/filings/18)' })
  await source.focus()
  await page.keyboard.press('Enter')
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByRole('button', { name: 'Close evidence inspector' })).toBeFocused()
  for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
    await page.keyboard.press(key)
    expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(source).toBeFocused()
})

test('replacement binds the same row pointer to the active dataset and bounds a long brief', async ({ page, browserName }, info) => {
  await page.goto('/')
  const filings = Array.from({ length: 18 }, (_, index) => ({
    id: `PRINT-${index + 1}`,
    form: 'Accounts',
    filed: `${2006 + index}-10-29`,
    financial_year: `${2005 + index}-${String(2006 + index).slice(-2)}`,
    unit: 'rupees',
    revenue: 1000 + index,
    profit: index === 0 ? 0 : -index,
  }))
  const events = Array.from({ length: 8 }, (_, index) => ({
    id: `EVENT-${index + 1}`,
    form: 'Director joined',
    filed: `2023-11-${String(index + 1).padStart(2, '0')}`,
    financial_year: null,
    name: 'Synthetic name for the long-content print verification '.repeat(10).trim(),
  }))
  const payload = { company: 'Release Print Fixture with an Extended Company Name Private Limited', filings: [...filings, ...events] }
  await page.getByLabel('Choose JSON file').setInputFiles({
    name: 'long-print.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload)),
  })
  const lens = page.locator('#lens')
  const source = lens.getByRole('button', { name: 'Open evidence for PRINT-1 (/filings/0)' })
  await source.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'PRINT-1' })).toBeVisible()
  await expect(dialog.getByLabel('Original filing record JSON')).toContainText('"profit":0')
  await expect(dialog.getByText('₹0', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.emulateMedia({ media: 'print' })
  const brief = page.locator('.business-brief')
  await expect(brief.getByRole('heading', { name: payload.company })).toBeVisible()
  const rows = brief.getByRole('table').getByRole('row')
  await expect(rows).toHaveCount(13)
  await expect(rows.nth(1)).toContainText('FY 2011-12')
  await expect(rows.last()).toContainText('PRINT-18 (/filings/17)')
  await expect(rows.last()).toContainText('−₹17')
  if (browserName === 'chromium') {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await page.pdf({ path: info.outputPath('long-business-brief.pdf'), preferCSSPageSize: true })
  }
})
