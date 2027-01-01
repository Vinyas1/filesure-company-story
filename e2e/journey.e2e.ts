import { Buffer } from 'node:buffer'
import { expect, test } from '@playwright/test'

test('filters the permanent journey before grouping and keeps evidence accessible on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/')
  const journey = page.locator('#journey')
  const list = journey.locator('.journey-list')
  const filters = journey.getByRole('group', { name: 'Filing category' })
  await expect(filters.getByRole('button')).toHaveText(['All 19', 'Financials 10', 'Ownership 4', 'Leadership 3', 'Loans 2'])
  await expect(journey.getByRole('status')).toHaveText('13 milestones')
  await expect(list.getByText('Annual return', { exact: true }).first()).toBeVisible()
  await filters.getByRole('button', { name: 'Financials 10' }).click()
  await expect(journey.getByRole('status')).toHaveText('8 milestones')
  await expect(list.getByText('Annual return', { exact: true })).toHaveCount(0)
  await expect(list.getByText('Superseded', { exact: true })).toBeVisible()
  await expect(list.getByText('Revision selected', { exact: true })).toBeVisible()
  const search = journey.getByRole('searchbox', { name: 'Search journey' })
  await search.fill('s1081')
  await expect(journey.getByRole('status')).toHaveText('1 milestone')
  await list.getByRole('button', { name: 'Inspect S1081 (/filings/6)', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('Original filing record JSON')).toContainText('29/10/2019')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await search.fill('no such filing')
  await expect(journey.getByText(/No milestones match/)).toBeVisible()
  await journey.getByRole('button', { name: 'Reset filters' }).click()
  await expect(search).toBeFocused()
  await expect(journey.getByRole('status')).toHaveText('13 milestones')
  await journey.getByLabel('Sort journey').selectOption('newest')
  await expect(list.getByRole('listitem').first().locator('time').first()).toHaveAttribute('datetime', '2025-10-30')
  await filters.getByRole('button', { name: 'Loans 2' }).click()
  await search.fill('sample bank')
  await expect(journey.getByRole('status')).toHaveText('2 milestones')
  await expect(list.getByRole('link', { name: 'Possible loan date conflict' })).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})

test('updates source counts and paginates the journey after a local upload', async ({ page }) => {
  await page.goto('/')
  const filings = Array.from({ length: 25 }, (_, index) => ({
    id: `D${index}`, form: 'Director joined', filed: `2025-01-${String(index + 1).padStart(2, '0')}`,
    financial_year: null, name: 'Example Director',
  }))
  await page.getByLabel('Choose JSON file').setInputFiles({
    name: 'journey.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ company: 'Local Journey', filings })),
  })
  const journey = page.locator('#journey')
  const filters = journey.getByRole('group', { name: 'Filing category' })
  await expect(filters.getByRole('button')).toHaveText(['All 25', 'Financials 0', 'Ownership 0', 'Leadership 25', 'Loans 0'])
  await expect(journey.getByRole('status')).toHaveText('25 milestones')
  await expect(journey.locator('.journey-day')).toHaveCount(24)
  await journey.getByRole('button', { name: 'Next journey page' }).click()
  await expect(journey.locator('.journey-day')).toHaveCount(1)
  await expect(journey.getByRole('button', { name: 'Inspect D24 (/filings/24)' })).toBeVisible()
})
