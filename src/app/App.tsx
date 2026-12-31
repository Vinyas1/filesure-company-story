import { ArrowUpRight, FlaskConical } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CompanyReport, ProcessResult } from '../domain/types'
import { BriefAction, BusinessBrief } from './BusinessBrief'
import { Brand } from './components'
import { CompanyJourney } from './CompanyJourney'
import { DataLens } from './DataLens'
import { DatasetPlayground, type ActiveDataset } from './DatasetPlayground'
import { EvidenceInspector } from './EvidenceInspector'
import { FinancialPerformance } from './FinancialPerformance'
import { IntegrityCentre } from './IntegrityCentre'
import { Overview } from './Overview'
import type { EvidenceTrigger, InspectSource } from './presentation'
import { createReportDetails } from './reportDetails'

const navigation = [
  { target: '#overview', label: 'Overview' },
  { target: '#financials', label: 'Financials' },
  { target: '#journey', label: 'Journey' },
  { target: '#integrity', label: 'Integrity' },
  { target: '#lens', label: 'Data Lens' },
  { target: '#dataset', label: 'Dataset' },
]

function ReportView({ demo }: { demo: CompanyReport }) {
  const [active, setActive] = useState<ActiveDataset>({ report: demo, name: 'Original sample', sample: true })
  const { report } = active
  const details = useMemo(() => active.details ?? createReportDetails(report), [active.details, report])
  const [selection, setSelection] = useState<number | 'dataset' | null>(null)
  const opener = useRef<EvidenceTrigger | null>(null)
  const openEvidence = useCallback((next: number | 'dataset', trigger?: EvidenceTrigger) => {
    const focused = trigger ?? document.activeElement
    if ((focused instanceof HTMLElement || focused instanceof SVGElement) && !focused.closest('dialog')) {
      opener.current = focused
    }
    setSelection(next)
  }, [])
  const inspect: InspectSource = useCallback((source, trigger) => {
    if (source.datasetId === report.source.id) openEvidence(source.index, trigger)
  }, [openEvidence, report.source.id])
  const close = () => setSelection(null)
  const changeDataset = (next: ActiveDataset) => {
    close()
    setActive(next)
  }
  const restoreFocus = () => {
    close()
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true })
    opener.current = null
  }
  const [section, setSection] = useState('#overview')
  useEffect(() => {
    const syncSection = () => setSection(window.location.hash || '#overview')
    syncSection()
    window.addEventListener('hashchange', syncSection)
    return () => window.removeEventListener('hashchange', syncSection)
  }, [])

  return (
    <>
      <div className="screen-report">
        <a href="#main-content" className="skip-link">Skip to report</a>
        <header className="site-header">
          <div className="container header-inner">
            <a className="brand-link" href="#overview" aria-label="FileSure overview"><Brand /></a>
            <nav aria-label="Company report" className="site-nav">
              {navigation.map(({ target, label }) => (
                <a href={target} key={target} aria-current={section === target ? 'location' : undefined}>{label}</a>
              ))}
            </nav>
            <a href="#dataset" className="fictional-badge" title={active.name} aria-label={active.sample ? undefined : `Active dataset: ${active.name}`}>
              <FlaskConical size={15} aria-hidden="true" /><span>{active.sample ? 'Fictional dataset' : active.name}</span>
            </a>
          </div>
        </header>
        <main className="container" id="main-content" tabIndex={-1}>
          <Overview report={report} inspect={inspect} />
          <FinancialPerformance key={`financial-${report.source.id}`} report={report} inspect={inspect} />
          <CompanyJourney key={`journey-${report.source.id}`} report={report} inspect={inspect} />
          <IntegrityCentre key={`integrity-${report.source.id}`} report={report} inspect={inspect} />
          <DataLens key={`lens-${report.source.id}`} report={report} details={details} inspect={inspect} />
          <DatasetPlayground active={active} details={details} changeDataset={changeDataset}
            reset={() => changeDataset({ report: demo, name: 'Original sample', sample: true })} />
          <BriefAction />
        </main>
        <footer className="site-footer">
          <div className="container footer-inner">
            <div><Brand /><p>{report.note ?? (active.sample ? 'This demonstration uses fictional company filings.' : 'Local dataset · unverified records.')}</p></div>
            <button type="button" className="text-button" onClick={(event) => openEvidence('dataset', event.currentTarget)}>
              Original dataset text <ArrowUpRight size={16} aria-hidden="true" />
            </button>
          </div>
        </footer>
        <EvidenceInspector key={report.source.id} report={report} details={details} selection={selection}
          inspect={inspect} close={close} onClosed={restoreFocus} />
      </div>
      <BusinessBrief active={active} />
    </>
  )
}

export function App({ result }: { result: ProcessResult }) {
  if (result.ok) return <ReportView demo={result.report} />
  return (
    <main className="container error-page">
      <Brand />
      <section className="panel notice" aria-labelledby="error-title">
        <h1 id="error-title">Dataset unavailable</h1>
        <ul>{result.issues.map((issue, index) => <li key={index}>{issue.field && `${issue.field} · `}{issue.message}</li>)}</ul>
      </section>
    </main>
  )
}
