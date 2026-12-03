import {
  LayoutDashboard, Mic, Receipt, Package, Tags, Boxes, Truck, Users, HandCoins, Wallet, BarChart3, Bell, UserCog, Settings, ShoppingBag,
} from 'lucide-react';

// `can` lists the permissions that unlock the page (any one is enough). No `can` = every signed-in user.
export const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, can: ['view_reports'] },
  { to: '/new-order', label: 'New Order', icon: Mic, can: ['create_orders'], highlight: true },
  { to: '/orders', label: 'Orders', icon: Receipt, can: ['create_orders', 'cancel_orders', 'view_reports'] },
  { to: '/products', label: 'Products', icon: Package, can: ['manage_products', 'manage_inventory', 'create_orders'] },
  { to: '/categories', label: 'Categories', icon: Tags, can: ['manage_products'] },
  { to: '/inventory', label: 'Inventory', icon: Boxes, can: ['manage_inventory', 'manage_products', 'view_reports'] },
  { to: '/purchases', label: 'Purchases', icon: ShoppingBag, can: ['manage_purchases'] },
  { to: '/suppliers', label: 'Suppliers', icon: Truck, can: ['manage_purchases'] },
  { to: '/customers', label: 'Customers', icon: Users, can: ['manage_customers', 'create_orders'] },
  { to: '/udhaar', label: 'Udhaar', icon: HandCoins, can: ['manage_customers', 'view_reports'] },
  { to: '/expenses', label: 'Expenses', icon: Wallet, can: ['manage_expenses'] },
  { to: '/reports', label: 'Reports', icon: BarChart3, can: ['view_reports'] },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/staff', label: 'Staff', icon: UserCog, can: ['manage_staff'] },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const allowed = (item, permissions = []) => !item.can || item.can.some((p) => permissions.includes(p));

/** The page a user lands on after signing in: the first one their role can open. */
export const homeFor = (permissions) => NAV.find((item) => item.can && allowed(item, permissions))?.to || '/notifications';
