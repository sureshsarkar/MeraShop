import { forwardRef, useId } from 'react';

/** Label + control + error. Works with react-hook-form's `register` (pass its result as props to Input/Select/Textarea). */
export function Field({ label, error, hint, required, children, className = '', htmlFor }) {
  return (
    <div className={className}>
      {label && (
        <label className="label" htmlFor={htmlFor}>
          {label}{required && <span className="text-danger"> *</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="field-error" role="alert">{typeof error === 'string' ? error : error.message}</p>}
    </div>
  );
}

export const Input = forwardRef(function Input({ label, error, hint, required, className = '', wrapperClass = '', prefix, suffix, ...rest }, ref) {
  const id = useId();
  const control = (
    <input ref={ref} id={id} className={`input ${error ? 'input-error' : ''} ${prefix ? 'pl-9' : ''} ${suffix ? 'pr-12' : ''} ${className}`} aria-invalid={!!error} {...rest} />
  );
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapperClass} htmlFor={id}>
      {prefix || suffix ? (
        <div className="relative">
          {prefix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted">{prefix}</span>}
          {control}
          {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted">{suffix}</span>}
        </div>
      ) : control}
    </Field>
  );
});

export const Textarea = forwardRef(function Textarea({ label, error, hint, required, className = '', wrapperClass = '', ...rest }, ref) {
  const id = useId();
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapperClass} htmlFor={id}>
      <textarea ref={ref} id={id} className={`input ${error ? 'input-error' : ''} ${className}`} aria-invalid={!!error} {...rest} />
    </Field>
  );
});

export const Select = forwardRef(function Select({ label, error, hint, required, className = '', wrapperClass = '', children, ...rest }, ref) {
  const id = useId();
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapperClass} htmlFor={id}>
      <select ref={ref} id={id} className={`input ${error ? 'input-error' : ''} ${className}`} aria-invalid={!!error} {...rest}>{children}</select>
    </Field>
  );
});

export function Checkbox({ label, hint, className = '', ...rest }) {
  return (
    <label className={`flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl py-2 ${className}`}>
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-500" {...rest} />
      <span>
        <span className="text-sm font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`flex min-h-[44px] items-center justify-between gap-4 py-1 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <span>
        <span className="text-sm font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <button
        type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-brand-600' : 'bg-slate-300'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}
