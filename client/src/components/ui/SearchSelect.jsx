import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useDebounce } from '../../lib/hooks.js';
import { Field } from './Form.jsx';

/**
 * Searchable single select.
 *  - local:  pass `options` ([{ value, label, hint }]) and it filters in memory.
 *  - remote: pass `load(query) => Promise<options>` and it searches the server as the user types.
 * `value` is the selected option object (or null) so remote selections still show a label.
 */
export default function SearchSelect({ label, error, required, placeholder = 'Search…', value, onChange, options, load, clearable = true, disabled, autoFocus, emptyText = 'Nothing found', footer }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState([]);
  const [loading, setLoading] = useState(false);
  const debounced = useDebounce(query, 250);
  const box = useRef(null);

  useEffect(() => {
    if (!load || !open) return undefined;
    let stale = false;
    setLoading(true);
    load(debounced).then((list) => { if (!stale) setRemote(list); }).catch(() => { if (!stale) setRemote([]); }).finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [load, debounced, open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); };
  }, [open]);

  const list = useMemo(() => {
    if (load) return remote;
    const q = query.trim().toLowerCase();
    const all = options || [];
    return (q ? all.filter((o) => `${o.label} ${o.hint || ''} ${o.search || ''}`.toLowerCase().includes(q)) : all).slice(0, 50);
  }, [load, remote, options, query]);

  const pick = (option) => { onChange(option); setOpen(false); setQuery(''); };

  return (
    <Field label={label} error={error} required={required}>
      <div ref={box} className="relative">
        {open ? (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              autoFocus className={`input pl-9 ${error ? 'input-error' : ''}`} value={query} placeholder={placeholder}
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'Enter' && list[0]) { e.preventDefault(); pick(list[0]); } }}
            />
          </div>
        ) : (
          <button
            type="button" disabled={disabled} autoFocus={autoFocus} onClick={() => setOpen(true)}
            className={`input flex items-center justify-between gap-2 text-left ${error ? 'input-error' : ''}`}
          >
            <span className={`truncate ${value ? '' : 'text-muted/70'}`}>{value?.label || placeholder}</span>
            <span className="flex shrink-0 items-center gap-1">
              {clearable && value && !disabled && (
                <span role="button" tabIndex={0} aria-label="Clear" className="rounded-full p-1 text-muted hover:bg-slate-100" onClick={(e) => { e.stopPropagation(); onChange(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onChange(null); } }}>
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
              <ChevronDown className="h-4 w-4 text-muted" />
            </span>
          </button>
        )}
        {open && (
          <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-100 bg-white py-1 shadow-pop">
            {loading && !list.length ? <p className="px-3 py-3 text-sm text-muted">Searching…</p> : list.length === 0 ? <p className="px-3 py-3 text-sm text-muted">{emptyText}</p> : list.map((o) => (
              <button type="button" key={o.value} onClick={() => pick(o)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-brand-50">
                <span className="min-w-0"><span className="block truncate font-medium">{o.label}</span>{o.hint && <span className="block truncate text-xs text-muted">{o.hint}</span>}</span>
                {value?.value === o.value && <Check className="h-4 w-4 shrink-0 text-brand-600" />}
              </button>
            ))}
            {footer && <div className="border-t border-slate-100 p-1">{footer(query, () => setOpen(false))}</div>}
          </div>
        )}
      </div>
    </Field>
  );
}
