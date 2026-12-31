import { ArrowUpRight, FileStack } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { SourceRef } from '../domain/types'
import type { InspectSource } from './presentation'

export function sourceLabel(source: SourceRef) {
  return source.filingId ? `${source.filingId} (${source.pointer})` : source.pointer
}

export function EvidenceLinks({ sources, inspect }: {
  sources: readonly SourceRef[]
  inspect: InspectSource
}) {
  const [expanded, setExpanded] = useState(false)
  const [page, setPage] = useState(0)
  const pageSize = 10
  const pages = Math.ceil(sources.length / pageSize)
  const extra = (count: number) => `+${count} ${count === 1 ? 'source' : 'sources'}`
  const visible = expanded ? sources.slice(page * pageSize, (page + 1) * pageSize) : sources.slice(0, 2)
  const idCounts = new Map<string, number>()
  for (const { filingId } of sources) {
    if (filingId) idCounts.set(filingId, (idCounts.get(filingId) ?? 0) + 1)
  }
  if (!sources.length) return null
  return (
    <span className="evidence-links">
      {visible.map((source, index) => (
        <button type="button" key={source.pointer} onClick={(event) => inspect(source, event.currentTarget)}
          className={`source-chip${!expanded && sources.length > 2 && index === 1 ? ' compact-extra' : ''}`}
          aria-label={`Inspect ${sourceLabel(source)}`} title={sourceLabel(source)}>
          <span className="source-chip-label">{source.filingId ?? source.pointer}
            {source.filingId && (idCounts.get(source.filingId) ?? 0) > 1 && ` · row ${source.index + 1}`}
          </span>
          <ArrowUpRight size={12} aria-hidden="true" />
        </button>
      ))}
      {sources.length > 2 && <button type="button" className="source-more" aria-expanded={expanded}
        onClick={() => { setExpanded(!expanded); setPage(0) }}>
        {expanded ? 'Fewer sources' : <><span className="source-more-wide">{extra(sources.length - 2)}</span>
          <span className="source-more-narrow">{extra(sources.length - 1)}</span></>}
      </button>}
      {expanded && pages > 1 && <span className="source-pages">
        <button type="button" className="source-more" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous sources</button>
        <span>{page + 1}/{pages}</span>
        <button type="button" className="source-more" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next sources</button>
      </span>}
    </span>
  )
}

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-icon"><FileStack size={20} strokeWidth={1.7} aria-hidden="true" /></span>
      <span>FileSure<span className="brand-period">.</span></span>
    </span>
  )
}

export function SectionHeading({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="section-heading">
      <h2 id={id}>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  )
}
