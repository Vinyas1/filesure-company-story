import { ChevronLeft, ChevronRight } from 'lucide-react'

export function pageOf<T>(items: readonly T[], requestedPage: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.max(0, Math.min(requestedPage, pages - 1))
  const start = page * pageSize
  return { page, pages, items: items.slice(start, start + pageSize), start }
}

export function Pagination({ name, page, pages, onPage }: {
  name: string
  page: number
  pages: number
  onPage: (page: number) => void
}) {
  if (pages < 2) return null
  return <nav className="pagination" aria-label={`${name} pages`}>
    <button type="button" aria-label={`Previous ${name} page`} disabled={page === 0}
      onClick={() => onPage(page - 1)}><ChevronLeft size={17} aria-hidden="true" /></button>
    <span aria-live="polite">Page {page + 1} of {pages}</span>
    <button type="button" aria-label={`Next ${name} page`} disabled={page + 1 >= pages}
      onClick={() => onPage(page + 1)}><ChevronRight size={17} aria-hidden="true" /></button>
  </nav>
}
