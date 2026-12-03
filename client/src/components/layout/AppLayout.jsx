import { useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Bell, LogOut, Menu, Mic, WifiOff, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api.js';
import { initials } from '../../lib/format.js';
import { roleLabel } from '../../lib/constants.js';
import { useOnline } from '../../lib/hooks.js';
import { useT } from '../../lib/i18n.js';
import { signedOut } from '../../store/authSlice.js';
import { setSidebar, setUnread } from '../../store/uiSlice.js';
import Logo from './Logo.jsx';
import { NAV, allowed } from './nav.js';

function SidebarLinks({ onNavigate }) {
  const permissions = useSelector((s) => s.auth.user?.permissions);
  const unread = useSelector((s) => s.ui.unread);
  const t = useT();
  return (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Main">
      {NAV.filter((item) => allowed(item, permissions)).map(({ to, label, icon: Icon, highlight }) => (
        <NavLink
          key={to} to={to} onClick={onNavigate}
          className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : highlight ? 'bg-brand-50 text-brand-700' : ''}`}
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate">{t(label)}</span>
          {to === '/notifications' && unread > 0 && <span className="rounded-full bg-danger px-1.5 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

export default function AppLayout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const { user, shop } = useSelector((s) => s.auth);
  const open = useSelector((s) => s.ui.sidebarOpen);
  const online = useOnline();
  const canSell = user?.permissions?.includes('create_orders');

  // Keep the unread badge fresh without hammering the server.
  useEffect(() => {
    let stop = false;
    const load = () => api.get('/notifications/unread-count').then((r) => { if (!stop) dispatch(setUnread(r.data.unread)); }).catch(() => {});
    load();
    const id = setInterval(load, 60000);
    return () => { stop = true; clearInterval(id); };
  }, [dispatch]);

  useEffect(() => { dispatch(setSidebar(false)); }, [location.pathname, dispatch]);

  const signOut = async () => {
    try { await api.post('/auth/logout'); } catch { /* signing out locally is enough */ }
    dispatch(signedOut());
    toast.success('Signed out');
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen">
      {/* desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-100 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-100 px-5"><Logo /></div>
        <SidebarLinks />
        <div className="border-t border-slate-100 p-3 text-center text-[11px] text-muted">Your Shop. Your Business. One Smart Solution.</div>
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/50" onClick={() => dispatch(setSidebar(false))} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] animate-slide-in flex-col bg-white shadow-pop">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
              <Logo />
              <button type="button" className="icon-btn" aria-label="Close menu" onClick={() => dispatch(setSidebar(false))}><X className="h-5 w-5" /></button>
            </div>
            <SidebarLinks onNavigate={() => dispatch(setSidebar(false))} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-slate-100 bg-white/90 px-3 backdrop-blur sm:px-6">
          <button type="button" className="icon-btn lg:hidden" aria-label="Open menu" onClick={() => dispatch(setSidebar(true))}><Menu className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{shop?.name}</p>
            <p className="truncate text-xs text-muted">{user?.name} · {roleLabel(user?.role)}</p>
          </div>
          {canSell && (
            <button type="button" onClick={() => navigate('/new-order')} className="btn btn-primary btn-sm !min-h-[40px] gap-1.5 sm:px-4">
              <Mic className="h-4 w-4" /><span className="hidden sm:inline">{t('New Order')}</span><span className="sm:hidden">New</span>
            </button>
          )}
          <button type="button" className="icon-btn relative" aria-label="Notifications" onClick={() => navigate('/notifications')}>
            <Bell className="h-5 w-5" /><UnreadDot />
          </button>
          <button type="button" className="icon-btn hidden sm:inline-flex" aria-label="Settings and profile" onClick={() => navigate('/settings')}>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{initials(user?.name)}</span>
          </button>
          <button type="button" className="icon-btn" aria-label={t('Sign out')} title={t('Sign out')} onClick={signOut}><LogOut className="h-5 w-5" /></button>
        </header>

        {!online && (
          <div className="no-print flex items-center justify-center gap-2 bg-warning-soft px-4 py-2 text-sm font-medium text-amber-900">
            <WifiOff className="h-4 w-4" /> You are offline. Changes cannot be saved until the connection is back.
          </div>
        )}

        <main className="flex-1 px-3 py-5 sm:px-6 lg:px-8"><div className="mx-auto w-full max-w-7xl"><Outlet /></div></main>
      </div>
    </div>
  );
}

function UnreadDot() {
  const unread = useSelector((s) => s.ui.unread);
  if (!unread) return null;
  return <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-white" />;
}
