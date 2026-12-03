import { Search, X } from 'lucide-react';

export function SearchBox({ value, onChange, placeholder = 'Search…', className = '' }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input className="input pl-9 pr-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {value && <button type="button" onClick={() => onChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted hover:bg-slate-100" aria-label="Clear search"><X className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

export function FilterBar({ children }) {
  return <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-3 sm:p-4">{children}</div>;
}

export function FilterSelect({ label, value, onChange, options, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="label !mb-1">{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function DateInput({ label, value, onChange, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="label !mb-1">{label}</span>
      <input type="date" className="input" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
