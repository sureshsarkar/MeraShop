import { ChevronLeft, ChevronRight, Inbox, AlertCircle, RefreshCw } from 'lucide-react';
import Button from './Button.jsx';

export function Badge({ tone = 'neutral', children, className = '' }) {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>;
}

export function PageHeader({ title, subtitle, actions, back }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back}
        <h1 className="text-xl font-bold sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, subtitle, actions, children, className = '', padded = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-sm font-bold">{title}</h2>
            {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={padded ? 'card-pad' : ''}>{children}</div>
    </section>
  );
}

const statTones = {
  brand: 'bg-brand-50 text-brand-600', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger', neutral: 'bg-slate-100 text-slate-600',
};

export function StatCard({ label, value, hint, icon: Icon, tone = 'brand', onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={`card card-pad flex items-start gap-3 text-left ${onClick ? 'transition hover:shadow-pop' : ''}`}>
      {Icon && <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${statTones[tone]}`}><Icon className="h-5 w-5" /></span>}
      <span className="min-w-0">
        <span className="block truncate text-xs font-medium text-muted">{label}</span>
        <span className="mt-0.5 block truncate text-xl font-bold tabular-nums">{value}</span>
        {hint && <span className="mt-0.5 block truncate text-xs text-muted">{hint}</span>}
      </span>
    </Tag>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, message, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><Icon className="h-7 w-7" /></span>
      <h3 className="font-semibold">{title}</h3>
      {message && <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-soft text-danger"><AlertCircle className="h-6 w-6" /></span>
      <p className="max-w-sm text-sm text-slate-700">{message}</p>
      {onRetry && <Button variant="outline" size="sm" icon={RefreshCw} className="mt-3" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton ${className}`} />;
}

export function TableSkeleton({ rows = 6, cols = 5 }) {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex gap-4">{Array.from({ length: cols }, (__, c) => <Skeleton key={c} className="h-5 flex-1" />)}</div>
      ))}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value} type="button" role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3.5 text-sm font-semibold transition ${value === t.value ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-ink'}`}
        >
          {t.label}{t.count != null && <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 text-[10px]">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.pages <= 1) return null;
  const { page, pages, total } = meta;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm">
      <span className="text-muted">{total} total</span>
      <div className="flex items-center gap-1">
        <button type="button" className="icon-btn h-9 w-9" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span className="min-w-[88px] text-center font-medium">Page {page} of {pages}</span>
        <button type="button" className="icon-btn h-9 w-9" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

/**
 * columns: [{ key, header, render?(row), className?, align? }]. On phones every row is a stacked card instead of a wide table.
 */
export function DataTable({ columns, rows, loading, error, onRetry, onRowClick, empty, meta, onPage, rowKey = (r) => r._id }) {
  if (loading && !rows?.length) return <TableSkeleton cols={Math.min(columns.length, 5)} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!rows?.length) return empty || <EmptyState title="Nothing here yet" />;
  const cell = (c, row) => (c.render ? c.render(row) : row[c.key]);
  return (
    <div className={loading ? 'opacity-60 transition' : ''}>
      <div className="table-wrap hidden md:block">
        <table className="tbl">
          <thead>
            <tr>{columns.map((c) => <th key={c.key} className={c.align === 'right' ? 'text-right' : ''}>{c.header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className={onRowClick ? 'row-click' : ''} onClick={onRowClick ? () => onRowClick(row) : undefined}>
                {columns.map((c) => <td key={c.key} className={`${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.className || ''}`}>{cell(c, row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-slate-100 md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className={`space-y-1.5 px-4 py-3 ${onRowClick ? 'cursor-pointer active:bg-brand-50' : ''}`}>
            {columns.map((c, i) => (
              <div key={c.key} className={i === 0 ? 'font-semibold' : 'flex items-start justify-between gap-3 text-sm'}>
                {i === 0 ? cell(c, row) : (<><span className="shrink-0 text-xs text-muted">{c.header}</span><span className="min-w-0 text-right">{cell(c, row)}</span></>)}
              </div>
            ))}
          </li>
        ))}
      </ul>
      <Pagination meta={meta} onPage={onPage} />
    </div>
  );
}

export function KeyValue({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}
