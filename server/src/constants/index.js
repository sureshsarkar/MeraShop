// Shared business constants. Keep in sync with client/src/lib/constants.js.

export const ROLES = ['owner', 'manager', 'cashier', 'inventory_manager'];

export const PERMISSIONS = [
  'manage_products',
  'create_orders',
  'cancel_orders',
  'view_reports',
  'manage_inventory',
  'manage_expenses',
  'manage_customers',
  'manage_purchases',
  'manage_staff',
  'manage_settings',
];

export const ROLE_PERMISSIONS = {
  owner: [...PERMISSIONS],
  manager: PERMISSIONS.filter((p) => !['manage_staff', 'manage_settings'].includes(p)),
  cashier: ['create_orders', 'manage_customers'],
  inventory_manager: ['manage_products', 'manage_inventory', 'manage_purchases'],
};

// Units. `decimal` says whether fractional quantities (1.5 Kg) make sense. `dimension`/`factor` allow Kg<->Gm and L<->ML conversion.
export const UNITS = {
  kg: { label: 'Kg', decimal: true, dimension: 'mass', factor: 1000 },
  gm: { label: 'Gm', decimal: true, dimension: 'mass', factor: 1 },
  l: { label: 'L', decimal: true, dimension: 'volume', factor: 1000 },
  ml: { label: 'ML', decimal: true, dimension: 'volume', factor: 1 },
  piece: { label: 'Piece', decimal: false },
  packet: { label: 'Packet', decimal: false },
  box: { label: 'Box', decimal: false },
  dozen: { label: 'Dozen', decimal: true },
  bundle: { label: 'Bundle', decimal: false },
  meter: { label: 'Meter', decimal: true },
};
export const UNIT_CODES = Object.keys(UNITS);

export const ORDER_STATUSES = ['completed', 'pending', 'cancelled', 'returned', 'partially_returned'];
export const SALE_STATUSES = ['completed', 'partially_returned', 'returned']; // orders that count as a sale in reports
export const PAYMENT_METHODS = ['cash', 'upi', 'card', 'credit', 'bank_transfer', 'other'];
export const PAYMENT_STATUSES = ['paid', 'partial', 'unpaid', 'refunded'];

export const INVENTORY_TYPES = [
  'opening', 'purchase', 'purchase_cancelled', 'sale', 'order_cancelled', 'sales_return',
  'stock_in', 'stock_out', 'adjustment', 'damaged', 'wasted',
];

export const EXPENSE_CATEGORIES = ['Shop Rent', 'Electricity', 'Transportation', 'Staff Salary', 'Maintenance', 'Packaging', 'Other Expenses'];

export const NOTIFICATION_TYPES = [
  'low_stock', 'out_of_stock', 'fast_selling', 'stock_adjustment', 'purchase_update',
  'daily_summary', 'pending_payment', 'inventory_alert',
];

export const DEFAULT_CATEGORIES = ['Groceries', 'Household', 'Kitchen', 'Electronics', 'Home Decor', 'Personal Care'];

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
