import { Link } from 'react-router-dom';
import { Mic, PackageCheck, ReceiptIndianRupee } from 'lucide-react';
import Logo from '../../components/layout/Logo.jsx';

const points = [
  { icon: Mic, text: 'Speak the order in Hindi, English or Hinglish — the bill writes itself.' },
  { icon: PackageCheck, text: 'Stock updates automatically with every sale and purchase.' },
  { icon: ReceiptIndianRupee, text: 'Real profit, udhaar and GST-ready invoices in one place.' },
];

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand-600 p-12 text-white lg:flex">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-500/50" />
        <div className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-brand-700/60" />
        <Logo light size={46} />
        <div className="relative max-w-md">
          <h2 className="text-3xl font-extrabold leading-tight">Your Shop. Your Business. One Smart Solution.</h2>
          <ul className="mt-8 space-y-5">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15"><Icon className="h-5 w-5" /></span>
                <span className="pt-1.5 text-sm text-brand-50">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-200">Built for kirana, general stores and market retailers.</p>
      </aside>

      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><Link to="/login"><Logo /></Link></div>
          <h1 className="text-2xl font-extrabold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
