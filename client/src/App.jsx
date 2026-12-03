import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { bootstrap, signedOut } from './store/authSlice.js';
import { setFormatTimeZone } from './lib/format.js';
import AppLayout from './components/layout/AppLayout.jsx';
import { NAV, allowed, homeFor } from './components/layout/nav.js';
import Logo from './components/layout/Logo.jsx';
import { Spinner } from './components/ui/Button.jsx';
import { EmptyState } from './components/ui/Display.jsx';
import { ShieldAlert } from 'lucide-react';

const page = (loader) => lazy(loader);
const Login = page(() => import('./pages/auth/Login.jsx'));
const Register = page(() => import('./pages/auth/Register.jsx'));
const ForgotPassword = page(() => import('./pages/auth/ForgotPassword.jsx'));
const ResetPassword = page(() => import('./pages/auth/ResetPassword.jsx'));
const Dashboard = page(() => import('./pages/Dashboard.jsx'));
const NewOrder = page(() => import('./pages/pos/NewOrder.jsx'));
const Orders = page(() => import('./pages/orders/Orders.jsx'));
const OrderDetail = page(() => import('./pages/orders/OrderDetail.jsx'));
const Products = page(() => import('./pages/products/Products.jsx'));
const Categories = page(() => import('./pages/Categories.jsx'));
const Inventory = page(() => import('./pages/Inventory.jsx'));
const Purchases = page(() => import('./pages/Purchases.jsx'));
const Suppliers = page(() => import('./pages/Suppliers.jsx'));
const Customers = page(() => import('./pages/Customers.jsx'));
const CustomerDetail = page(() => import('./pages/CustomerDetail.jsx'));
const Udhaar = page(() => import('./pages/Udhaar.jsx'));
const Expenses = page(() => import('./pages/Expenses.jsx'));
const Reports = page(() => import('./pages/Reports.jsx'));
const Notifications = page(() => import('./pages/Notifications.jsx'));
const Staff = page(() => import('./pages/Staff.jsx'));
const Settings = page(() => import('./pages/Settings.jsx'));

const Loading = () => (
  <div className="flex min-h-[40vh] items-center justify-center text-brand-600"><Spinner className="h-7 w-7" /></div>
);

function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4"><Logo size={56} /><Spinner className="h-6 w-6 text-brand-600" /></div>
  );
}

function RequireAuth({ children }) {
  const status = useSelector((s) => s.auth.status);
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function GuestOnly({ children }) {
  const { status, user } = useSelector((s) => s.auth);
  if (status === 'loading') return <Splash />;
  if (status === 'ready') return <Navigate to={homeFor(user.permissions)} replace />;
  return children;
}

/** Hides pages the signed-in role cannot use (the server enforces the same rules; this is only for a clean experience). */
function Guard({ path, children }) {
  const permissions = useSelector((s) => s.auth.user?.permissions);
  const item = NAV.find((n) => n.to === path);
  if (item && !allowed(item, permissions)) {
    return <EmptyState icon={ShieldAlert} title="You do not have access to this page" message="Ask the shop owner to change your role if you need it." />;
  }
  return children;
}

const guarded = (path, element) => <Route path={path} element={<Guard path={path}>{element}</Guard>} />;

function Home() {
  const permissions = useSelector((s) => s.auth.user?.permissions);
  return <Navigate to={homeFor(permissions)} replace />;
}

export default function App() {
  const dispatch = useDispatch();
  const status = useSelector((s) => s.auth.status);

  useEffect(() => {
    if (status === 'loading') dispatch(bootstrap());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Any API call answering 401 means the session ended (expired, password changed, account switched off).
  useEffect(() => {
    const onUnauthorized = () => dispatch(signedOut());
    window.addEventListener('merashop:unauthorized', onUnauthorized);
    return () => window.removeEventListener('merashop:unauthorized', onUnauthorized);
  }, [dispatch]);

  useEffect(() => { setFormatTimeZone(); }, []);

  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="/forgot-password" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route index element={<Home />} />
          {guarded('/dashboard', <Dashboard />)}
          {guarded('/new-order', <NewOrder />)}
          {guarded('/orders', <Orders />)}
          {guarded('/orders/:id', <OrderDetail />)}
          {guarded('/products', <Products />)}
          {guarded('/categories', <Categories />)}
          {guarded('/inventory', <Inventory />)}
          {guarded('/purchases', <Purchases />)}
          {guarded('/suppliers', <Suppliers />)}
          {guarded('/customers', <Customers />)}
          {guarded('/customers/:id', <CustomerDetail />)}
          {guarded('/udhaar', <Udhaar />)}
          {guarded('/expenses', <Expenses />)}
          {guarded('/reports', <Reports />)}
          {guarded('/notifications', <Notifications />)}
          {guarded('/staff', <Staff />)}
          {guarded('/settings', <Settings />)}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
