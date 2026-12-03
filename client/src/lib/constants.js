// Keep in sync with server/src/constants/index.js

export const UNITS = [
  { value: 'kg', label: 'Kg', decimal: true }, { value: 'gm', label: 'Gm', decimal: true }, { value: 'l', label: 'L', decimal: true },
  { value: 'ml', label: 'ML', decimal: true }, { value: 'piece', label: 'Piece', decimal: false }, { value: 'packet', label: 'Packet', decimal: false },
  { value: 'box', label: 'Box', decimal: false }, { value: 'dozen', label: 'Dozen', decimal: true }, { value: 'bundle', label: 'Bundle', decimal: false },
  { value: 'meter', label: 'Meter', decimal: true },
];
export const UNIT_LABELS = Object.fromEntries(UNITS.map((u) => [u.value, u.label]));
export const unitAllowsDecimal = (unit) => UNITS.find((u) => u.value === unit)?.decimal ?? false;

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' },
  { value: 'credit', label: 'Udhaar (credit)' }, { value: 'bank_transfer', label: 'Bank transfer' }, { value: 'other', label: 'Other' },
];
export const paymentLabel = (value) => PAYMENT_METHODS.find((m) => m.value === value)?.label || value;

export const ORDER_STATUS = {
  completed: { label: 'Completed', tone: 'success' }, pending: { label: 'Pending', tone: 'warning' }, cancelled: { label: 'Cancelled', tone: 'danger' },
  returned: { label: 'Returned', tone: 'neutral' }, partially_returned: { label: 'Partially returned', tone: 'warning' },
};
export const PAYMENT_STATUS = {
  paid: { label: 'Paid', tone: 'success' }, partial: { label: 'Partly paid', tone: 'warning' }, unpaid: { label: 'Unpaid', tone: 'danger' }, refunded: { label: 'Refunded', tone: 'neutral' },
};

export const EXPENSE_CATEGORIES = ['Shop Rent', 'Electricity', 'Transportation', 'Staff Salary', 'Maintenance', 'Packaging', 'Other Expenses'];

export const ROLES = [
  { value: 'manager', label: 'Manager', hint: 'Everything except staff and shop settings' },
  { value: 'cashier', label: 'Cashier', hint: 'Create orders and manage customers' },
  { value: 'inventory_manager', label: 'Inventory Manager', hint: 'Products, stock and purchases' },
];
export const roleLabel = (role) => (role === 'owner' ? 'Owner' : ROLES.find((r) => r.value === role)?.label || role);

export const PERMISSION_LABELS = {
  manage_products: 'Manage products', create_orders: 'Create orders', cancel_orders: 'Cancel & return orders', view_reports: 'View reports',
  manage_inventory: 'Manage inventory', manage_expenses: 'Manage expenses', manage_customers: 'Manage customers', manage_purchases: 'Manage purchases',
  manage_staff: 'Manage staff', manage_settings: 'Manage shop settings',
};

export const INVENTORY_TYPE_LABELS = {
  opening: 'Opening stock', purchase: 'Purchase', purchase_cancelled: 'Purchase cancelled', sale: 'Sale', order_cancelled: 'Order cancelled', sales_return: 'Sales return',
  stock_in: 'Stock in', stock_out: 'Stock out', adjustment: 'Stock count', damaged: 'Damaged', wasted: 'Wasted',
};

export const NOTIFICATION_TONE = { info: 'brand', success: 'success', warning: 'warning', danger: 'danger' };
export const RANGES = [
  { value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'last7', label: 'Last 7 days' }, { value: 'last30', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' }, { value: 'last_month', label: 'Last month' }, { value: 'this_year', label: 'This year' },
  { value: 'this_fy', label: 'This financial year' }, { value: 'custom', label: 'Custom range' },
];
