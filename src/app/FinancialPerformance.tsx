import { ChevronDown, Table2 } from 'lucide-react'
import { lazy, memo, Suspense, useMemo, useState } from 'react'
import { formatPaise } from '../domain/financials'
import type { CompanyReport } from '../domain/types'
import { EvidenceLinks, SectionHeading } from './components'
import { pageOf, Pagination } from './Pagination'
import { calculationText, chartSlots, type InspectSource } from './presentation'

const FinancialChart = lazy(() => import('./FinancialChart'))

function ExactValues({ report, inspect }: { report: CompanyReport; inspect: InspectSource }) {
  const [page, setPage] = useState(0)
  const slots = useMemo(() => chartSlots(report, 'revenue'), [report])
  const comparisons = useMemo(() => new Map(report.comparisons.map((comparison) => [comparison.fy.label, comparison])), [report.comparisons])
  const gaps = useMemo(() => new Map(report.gaps.map((gap) => [`gap-${gap.first.label}`, gap])), [report.gaps])
  const visible = pageOf(slots, page, 20)
  return (
    <details className="financial-table">
      <summary><Table2 size={18} aria-hidden="true" /> Exact values and year-over-year comparisons
        <ChevronDown className="summary-chevron" size={18} aria-hidden="true" />
      </summary>
      <div className="table-scroll" role="region" aria-label="Financial accounts table" tabIndex={0}>
        <table>
          <caption className="sr-only">Reported amounts in Indian rupees and year-over-year comparisons by financial year</caption>
          <thead><tr>
            <th scope="col">Financial year</th><th scope="col">Revenue</th><th scope="col">Profit</th>
            <th scope="col">Revenue YoY</th><th scope="col">Profit change YoY</th><th scope="col">Evidence</th>
          </tr></thead>
          <tbody>{visible.items.map((slot) => {
            const row = slot.row
            if (!row) {
              return <tr key={slot.key} className="table-gap">
                <th scope="row">{slot.fullLabel}</th><td colSpan={4}>Accounts missing</td>
                <td><EvidenceLinks sources={gaps.get(slot.key)?.sources ?? []} inspect={inspect} /></td>
              </tr>
            }
            const comparison = comparisons.get(row.fy.label)
            return (
              <tr key={slot.key}>
                <th scope="row">{row.fy.label}
                  {row.status === 'unresolved' && <small className="table-note">Unresolved</small>}
                  {slot.flagged && <small className="table-note">Revenue caution</small>}
                </th>
                <td>{row.revenue ? formatPaise(row.revenue.paise) : 'Unavailable'}</td>
                <td>{row.profit ? formatPaise(row.profit.paise) : 'Unavailable'}</td>
                <td>
                  {calculationText(comparison?.revenueGrowthPercent ?? null, (growth) => `${growth.toFixed(1)}%`)}
                  <EvidenceLinks sources={comparison?.revenueGrowthPercent.sources ?? []} inspect={inspect} />
                </td>
                <td>
                  {calculationText(comparison?.profitChange ?? null, ({ paise, transition }) =>
                    `${formatPaise(paise)}${transition ? ` · ${transition.replaceAll('-', ' ')}` : ''}`)}
                  <EvidenceLinks sources={comparison?.profitChange.sources ?? []} inspect={inspect} />
                </td>
                <td><EvidenceLinks sources={row.sources} inspect={inspect} /></td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
      <Pagination name="financial table" {...visible} onPage={setPage} />
    </details>
  )
}

export const FinancialPerformance = memo(function FinancialPerformance({ report, inspect }: {
  report: CompanyReport
  inspect: InspectSource
}) {
  return (
    <section id="financials" className="report-section" aria-labelledby="financials-heading">
      <SectionHeading id="financials-heading" title="Financial performance">Accounts by financial year</SectionHeading>
      <div className="panel finance-panel">
        <Suspense fallback={<p className="chart-frame chart-empty" role="status">Loading financial chart</p>}>
          <FinancialChart report={report} inspect={inspect} />
        </Suspense>
        {report.observations.length > 0 && <ExactValues report={report} inspect={inspect} />}
      </div>
    </section>
  )
})
