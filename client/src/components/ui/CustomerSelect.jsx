import { useCallback } from 'react';
import { UserPlus } from 'lucide-react';
import SearchSelect from './SearchSelect.jsx';
import { api } from '../../lib/api.js';
import { inr } from '../../lib/format.js';

export const customerOption = (c) => ({ value: c._id, label: c.name, hint: `${c.phone || 'No phone'}${c.balancePaise > 0 ? ` · owes ${inr(c.balancePaise)}` : ''}`, customer: c });

/** Search existing customers by name or phone. `value` / `onChange` use the customer object (not the option). */
export default function CustomerSelect({ value, onChange, label = 'Customer', placeholder = 'Search customer by name or phone…', onAddNew, error }) {
  const load = useCallback(async (query) => {
    const res = await api.get('/customers', { params: { search: query || undefined, limit: 20 } });
    return res.data.map(customerOption);
  }, []);

  return (
    <SearchSelect
      label={label} placeholder={placeholder} load={load} error={error}
      value={value ? customerOption(value) : null}
      onChange={(option) => onChange(option ? option.customer : null)}
      emptyText="No customer found"
      footer={onAddNew ? (query, close) => (
        <button type="button" onClick={() => { close(); onAddNew(query); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-brand-600 hover:bg-brand-50">
          <UserPlus className="h-4 w-4" /> Add {query ? `“${query}”` : 'a new customer'}
        </button>
      ) : undefined}
    />
  );
}
