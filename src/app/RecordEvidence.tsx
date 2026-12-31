import { useState } from 'react'
import { formatPaise } from '../domain/financials'
import type { FilingRecord } from '../domain/types'
import { EvidenceLinks } from './components'
import { pageOf, Pagination } from './Pagination'
import { formatFiled, type InspectSource } from './presentation'
import { sourceForm, type ReportDetails } from './reportDetails'

const decisionLabel = {
  duplicate: 'Equivalent source copies',
  conflict: 'Conflicting filing ID',
  selected: 'Selected Accounts',
  superseded: 'Superseded Accounts',
  unresolved: 'Selection unresolved',
}

export function SourceJson({ text, label }: { text: string; label: string }) {
  const [full, setFull] = useState(false)
  const previewLimit = 12_000
  const truncated = text.length > previewLimit
  return <>
    <pre className="source-json" tabIndex={0} aria-label={label}>{full ? text : text.slice(0, previewLimit)}</pre>
    {truncated && <button className="text-button" type="button" aria-expanded={full} onClick={() => setFull(!full)}>
      {full ? 'Show shorter JSON preview' : 'Show complete JSON'}
    </button>}
  </>
}

export function InterpretedRecord({ record }: { record: FilingRecord }) {
  const displayed = new Set(['id', 'form', 'filed', 'financial_year', 'unit', 'revenue', 'profit', 'capital_inr', 'raised_inr', 'amount_inr'])
  const otherFields: [string, unknown][] = Object.entries(record.validated ?? {})
    .filter(([key, value]) => !displayed.has(key) && value !== undefined)
  return <>
    <dl className="evidence-facts">
      <div><dt>Source pointer</dt><dd><code>{record.source.pointer}</code></dd></div>
      <div><dt>Form</dt><dd>{sourceForm(record)}{!record.validated && ' (unvalidated)'}</dd></div>
      <div><dt>Normalized filed date</dt><dd>{record.filed ? formatFiled(record.filed.iso) : 'Unavailable'}</dd></div>
      <div><dt>Declared financial year</dt><dd>{record.fy?.label ?? 'Unavailable'}</dd></div>
    </dl>
    {otherFields.length > 0 && <dl className="evidence-facts additional-facts">
      {otherFields.map(([key, value]) => <div key={key}><dt><code>{key}</code></dt>
        <dd>{Array.isArray(value) ? value.join(', ') : typeof value === 'number' ? value.toLocaleString('en-IN') : String(value)}</dd>
      </div>)}
    </dl>}
    {Object.values(record.money).length > 0 && <section className="drawer-section">
      <h3>Monetary values</h3>
      <ul className="conversion-list">{Object.values(record.money).map((money) => (
        <li key={money.field}>
          <code>{money.field}</code>
          <strong>{formatPaise(money.paise)}</strong>
          <p>Source {money.originalNumber} {money.originalUnit} × {money.rupeesPerUnit.toLocaleString('en-IN')} INR per unit</p>
        </li>
      ))}</ul>
    </section>}
  </>
}

export function RecordDecisions({ record, details, inspect }: {
  record: FilingRecord
  details: ReportDetails
  inspect: InspectSource
}) {
  const [decisionPage, setDecisionPage] = useState(0)
  const [issuePage, setIssuePage] = useState(0)
  const decisions = pageOf(details.decisions.get(record.source.index) ?? [], decisionPage, 6)
  const issues = pageOf(details.issues.get(record.source.index) ?? [], issuePage, 6)
  const extraFields = details.extraFields.get(record.source.index)
  return <>
    {decisions.items.length > 0 && <section className="drawer-section">
      <h3>Reconciliation decisions</h3>
      {decisions.items.map((decision, index) => (
        <div className="drawer-decision" key={`${decision.kind}-${decisions.start + index}`}>
          <strong>{decision.kind === 'superseded' && decision.selected?.pointer === record.source.pointer
            ? 'Replaces earlier Accounts' : decisionLabel[decision.kind]}</strong><p>{decision.reason}</p>
          <EvidenceLinks sources={decision.sources} inspect={inspect} />
        </div>
      ))}
      <Pagination name="decision" {...decisions} onPage={setDecisionPage} />
    </section>}
    {(issues.items.length > 0 || extraFields) && <section className="drawer-section">
      <h3>Source notes</h3>
      {issues.items.map((issue, index) => <p key={`${issue.code}-${issues.start + index}`}>
        <strong>{issue.severity === 'error' ? 'Data error' : issue.severity === 'caution' ? 'Caution' : 'Data decision'}</strong>
        {issue.field && <> · <code>{issue.field}</code></>} · {issue.message}
      </p>)}
      <Pagination name="source note" {...issues} onPage={setIssuePage} />
      {extraFields && <p><strong>Uninterpreted fields retained in the original row</strong>{' '}
        <code>{extraFields.slice(0, 12).join(', ')}</code>{extraFields.length > 12 && ` and ${extraFields.length - 12} more`}.
      </p>}
    </section>}
  </>
}
