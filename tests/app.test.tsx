import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import demo from '../filings.json?raw'
import { App } from '../src/app/App'
import { processDataset } from '../src/domain/report'

it('renders the bundled report with separate timelines, evidence, and audit outcomes', () => {
  const html = renderToStaticMarkup(<App result={processDataset(demo)} />)
  expect(html).toContain('Tarangini Packaging Private Limited')
  expect(html).toContain('Accounts by financial year')
  expect(html).toContain('Timeline by filed date')
  expect(html).toContain('Filed 2021-01-12')
  expect(html).toContain('Original dataset text')
  expect(html).toContain('S1166 (/filings/12)')
  expect(html).toContain('S1081 (/filings/6)')
  expect(html).toContain('Reported figure flagged for review')
})

it('renders a visible error message for invalid input', () => {
  const html = renderToStaticMarkup(<App result={processDataset('{')} />)
  expect(html).toContain('Dataset unavailable')
  expect(html).toContain('valid JSON document')
})
