import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatPaise } from '../domain/financials'
import type { CompanyReport } from '../domain/types'
import { chartSlots, compactMoney, type ChartSlot, type InspectSource, type Metric } from './presentation'

const chartWindow = 12

function Point({ cx, cy, payload, inspect }: {
  cx?: number
  cy?: number
  payload?: ChartSlot
  inspect: InspectSource
}) {
  const source = payload?.row?.selected
  if (cx == null || cy == null || !payload || payload.value == null || !source) return null
  return (
    <g role="button" tabIndex={0} className="chart-point" onClick={(event) => inspect(source, event.currentTarget)}
      aria-label={`Inspect ${payload.fullLabel}: ${formatPaise(payload.value)}${payload.flagged ? ', caution' : ''}`}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          inspect(source, event.currentTarget)
        }
      }}>
      <circle cx={cx} cy={cy} r={12} fill="transparent" />
      {payload.flagged
        ? <path d={`M ${cx} ${cy - 7} L ${cx + 7} ${cy} L ${cx} ${cy + 7} L ${cx - 7} ${cy} Z`}
          fill="#CB8C38" stroke="white" strokeWidth="2" />
        : <circle cx={cx} cy={cy} r={4.5} fill="#157C77" stroke="white" strokeWidth="1.5" />}
      <circle className="point-focus" cx={cx} cy={cy} r={10} fill="none" stroke="#14253D" strokeWidth="1.5" />
    </g>
  )
}

export default function FinancialChart({ report, inspect }: { report: CompanyReport; inspect: InspectSource }) {
  const [metric, setMetric] = useState<Metric>('revenue')
  const [pageFromEnd, setPageFromEnd] = useState(0)
  const slots = chartSlots(report, metric)
  const pageCount = Math.ceil(slots.length / chartWindow)
  const page = Math.min(pageFromEnd, Math.max(0, pageCount - 1))
  const end = slots.length - page * chartWindow
  const visible = slots.slice(Math.max(0, end - chartWindow), end)
  const plot = visible.map((slot) => ({
    ...slot, reported: slot.flagged ? null : slot.value, caution: slot.flagged ? slot.value : null,
  }))
  const byKey = new Map(visible.map((slot) => [slot.key, slot]))
  const metricLabel = metric === 'revenue' ? 'Revenue' : 'Profit'
  const hasValues = visible.some((slot) => slot.value != null)
  const visibleGaps = visible.filter((slot) => slot.missing)
  return (
    <>
      <div className="finance-controls">
        <div>
          <h3 id="chart-title">{metricLabel} by financial year</h3>
          <p>Reported amounts in INR</p>
        </div>
        <div className="segmented" role="group" aria-label="Financial metric">
          {(['revenue', 'profit'] as const).map((option) => (
            <button key={option} type="button" aria-pressed={metric === option} onClick={() => setMetric(option)}>
              {option === 'revenue' ? 'Revenue' : 'Profit'}
            </button>
          ))}
        </div>
      </div>
      {hasValues ? (
        <div className="chart-frame" role="region" aria-labelledby="chart-title">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={plot} margin={{ top: 16, right: 17, bottom: 6, left: 0 }} accessibilityLayer={false}>
              <CartesianGrid vertical={false} stroke="#e8eae6" strokeDasharray="3 4" />
              <XAxis dataKey="key" axisLine={false} tickLine={false} minTickGap={14} tickMargin={11}
                tick={{ fill: '#576473', fontSize: 11 }} tickFormatter={(key: string) => byKey.get(key)?.label ?? key}
                padding={{ left: 10, right: 3 }} />
              <YAxis width={60} axisLine={false} tickLine={false} tickMargin={7} tickCount={5}
                tick={{ fill: '#576473', fontSize: 11 }} tickFormatter={(value: number) => compactMoney(value, true)} />
              <ReferenceLine y={0} stroke="#7d8994" strokeWidth={1.2} />
              {visibleGaps.map((slot) => (
                <ReferenceLine key={slot.key} x={slot.key}
                  stroke="#9c8b71" strokeOpacity={0.75} strokeDasharray="3 5" />
              ))}
              <Tooltip filterNull={false} isAnimationActive={false} cursor={{ stroke: '#9bb1af', strokeDasharray: '3 4' }}
                content={({ active, label }) => {
                  const slot = typeof label === 'string' ? byKey.get(label) : undefined
                  if (!active || !slot) return null
                  return <div className="chart-tooltip">
                    <strong>{slot.fullLabel}</strong>
                    <span>{slot.value != null ? formatPaise(slot.value) : slot.missing ? 'Accounts missing' : 'Amount unavailable'}</span>
                    {slot.flagged && <span className="chart-tooltip-caution">Reported revenue flagged for review</span>}
                  </div>
                }} />
              <Line dataKey="reported" name={metricLabel} stroke="#157C77" strokeWidth={2.75}
                isAnimationActive={false} connectNulls={false} activeDot={false}
                dot={(props) => <Point {...props} key={`reported-${props.index}`}
                  payload={props.payload?.flagged ? undefined : props.payload} inspect={inspect} />} />
              <Line dataKey="caution" name="Reported with caution" stroke="none" isAnimationActive={false}
                connectNulls={false} activeDot={false}
                dot={(props) => <Point {...props} key={`caution-${props.index}`}
                  payload={props.payload?.flagged ? props.payload : undefined} inspect={inspect} />} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="chart-empty">No usable {metric} figures are available for these financial years.</p>}
      <div className="chart-footer">
        <div className="legend" aria-label="Chart legend">
          <span><i className="legend-line" />Reported {metric}</span>
          {visibleGaps.length > 0 && <span><i className="legend-gap" />Missing Accounts</span>}
          {visible.some((slot) => slot.flagged) && <span><i className="legend-flag" />Reported with caution</span>}
        </div>
        {pageCount > 1 && <div className="chart-pager">
          <button type="button" disabled={page >= pageCount - 1} onClick={() => setPageFromEnd(page + 1)}
            aria-label="Earlier financial years"><ChevronLeft size={18} /></button>
          <button type="button" disabled={page === 0} onClick={() => setPageFromEnd(page - 1)}
            aria-label="Later financial years"><ChevronRight size={18} /></button>
        </div>}
      </div>
    </>
  )
}
