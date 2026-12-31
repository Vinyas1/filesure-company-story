import { AlertTriangle, ArrowDown, ArrowRight, BookOpen, CalendarDays, ChartNoAxesCombined, Percent, Wallet } from 'lucide-react'
import { formatPaise } from '../domain/financials'
import type { CompanyReport, Money } from '../domain/types'
import { EvidenceLinks } from './components'
import { calculationText, compactMoney, type InspectSource } from './presentation'

function MoneyValue({ money }: { money: Money | null | undefined }) {
  return money
    ? <span title={formatPaise(money.paise)}>{compactMoney(money.paise)}</span>
    : <span className="unavailable">Unavailable</span>
}

export function Overview({ report, inspect }: { report: CompanyReport; inspect: InspectSource }) {
  const latest = report.latest
  const facts = report.story.filter((claim) => claim.kind === 'fact')
  const moneyCards = [
    { title: 'Reported revenue', icon: ChartNoAxesCombined, money: latest?.revenue },
    { title: 'Reported profit', icon: Wallet, money: latest?.profit },
  ]
  const caution = report.issues.find((issue) => issue.code === 'revenue-outlier')
  const gap = report.gaps.at(-1)

  return (
    <section id="overview" aria-labelledby="company-title" className="overview-section">
      <div className="hero-grid">
        <div className="hero-main">
          <p className="eyebrow"><span className="status-dot" />Company overview</p>
          <h1 id="company-title">{report.company}</h1>
          <div className="hero-meta">
            {latest && <span><CalendarDays size={15} aria-hidden="true" /> Latest reported FY <strong>{latest.fy.label}</strong></span>}
            <span>{report.records.length} source records</span>
          </div>
          <div className="hero-actions">
            <a className="primary-link" href="#financials">Explore financials <ArrowDown size={15} aria-hidden="true" /></a>
            <a className="text-button" href="#brief">Business brief <ArrowRight size={15} aria-hidden="true" /></a>
          </div>
        </div>
        <aside className="story-card panel" aria-labelledby="story-title">
          <span className="icon-tile"><BookOpen size={19} aria-hidden="true" /></span>
          <h2 id="story-title">The one-minute story</h2>
          {facts.length ? facts.map((fact) => (
            <div className="story-claim" key={fact.text}>
              <p>{fact.text}</p>
              <EvidenceLinks sources={fact.sources} inspect={inspect} />
            </div>
          )) : <p>No supported financial story is available from these filings.</p>}
          {gap && <p className="story-gap">The dataset has no accounts for FY {gap.first.label}{gap.first.label === gap.last.label ? '' : ` through ${gap.last.label}`}.{' '}
            <EvidenceLinks sources={gap.sources} inspect={inspect} />
          </p>}
        </aside>
      </div>
      {report.status === 'empty' && <p className="panel notice">This dataset contains no filing rows.</p>}
      {report.status === 'partial' && <p className="panel notice">Partial report. Some source rows or fields could not be interpreted.</p>}
      {latest && <div className="kpi-grid" aria-label={`Financial highlights for FY ${latest.fy.label}`}>
        {moneyCards.map(({ title, icon: Icon, money }) => (
          <article key={title} className="kpi-card panel">
            <div className="kpi-label"><Icon size={18} aria-hidden="true" /><h2>{title}</h2></div>
            <p className="kpi-value"><MoneyValue money={money} /></p>
            <div className="kpi-footer"><span>FY {latest.fy.label}</span>
              <EvidenceLinks sources={money ? [money.source] : latest.sources} inspect={inspect} />
            </div>
          </article>
        ))}
        <article className="kpi-card panel">
          <div className="kpi-label"><Percent size={18} aria-hidden="true" /><h2>Calculated profit margin</h2></div>
          <p className="kpi-value">{report.margin?.status === 'available'
            ? calculationText(report.margin, (value) => `${value.toFixed(1)}%`)
            : <span className="unavailable" title={calculationText(report.margin, String)}>Unavailable</span>}</p>
          <div className="kpi-footer"><span>Profit ÷ revenue</span>
            <EvidenceLinks sources={report.margin?.sources ?? latest.sources} inspect={inspect} />
          </div>
        </article>
      </div>}
      {latest && <p className="rounding-note">Compact currency is rounded to at most three decimals and percentages to one. The financial table and evidence show exact amounts.</p>}
      {caution && <aside className="caution-banner">
        <AlertTriangle size={20} aria-hidden="true" />
        <div><strong>Comparability caution · FY {caution.years?.[0]}</strong>
          <p>{caution.message} Comparisons involving this year are withheld.{' '}
            <EvidenceLinks sources={caution.sources} inspect={inspect} />
          </p>
        </div>
        <a href="#integrity">Review issue <ArrowRight size={15} aria-hidden="true" /></a>
      </aside>}
    </section>
  )
}
