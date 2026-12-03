export default function Logo({ size = 40, withText = true, light = false }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
        <rect width="48" height="48" rx="13" fill={light ? '#fff' : '#6F1E51'} />
        <path d="M13 33V16.5l11 10 11-10V33" fill="none" stroke={light ? '#6F1E51' : '#fff'} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="12" r="2.4" fill="#E69A28" />
      </svg>
      {withText && (
        <span className={`text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-brand-600'}`}>
          Mera<span className={light ? 'text-brand-200' : 'text-brand-500'}>Shop</span>
        </span>
      )}
    </span>
  );
}
