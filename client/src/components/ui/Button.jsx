import { Loader2 } from 'lucide-react';

const variants = {
  primary: 'btn-primary', secondary: 'btn-secondary', outline: 'btn-outline', ghost: 'btn-ghost', danger: 'btn-danger', success: 'btn-success',
};
const sizes = { sm: 'btn-sm', md: '', lg: 'btn-lg' };

export function Spinner({ className = 'h-4 w-4' }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden="true" />;
}

export default function Button({ variant = 'primary', size = 'md', loading = false, icon: Icon, children, className = '', type = 'button', disabled, ...rest }) {
  return (
    <button type={type} className={`btn ${variants[variant]} ${sizes[size]} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <Spinner /> : Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className = '', ...rest }) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}>
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
