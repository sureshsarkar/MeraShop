import { z } from 'zod';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, ROLES, UNIT_CODES } from '../constants/index.js';

// ---- building blocks -----------------------------------------------------------------------------------------------
export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const paise = z.number().int('Amount must be in whole paise').min(0).max(10_000_000_000);
const positivePaise = paise.refine((v) => v > 0, 'Amount must be more than zero');
const quantity = z.number().positive('Quantity must be more than zero').max(10_000_000);
const text = (max = 200) => z.string().trim().max(max);
const optionalText = (max = 200) => z.union([text(max), z.literal(null)]).optional().transform((v) => (v ? v : undefined));
const requiredText = (max = 120, label = 'This field') => z.string().trim().min(1, `${label} is required`).max(max);
const phone = z.union([z.string().trim().regex(/^[0-9+\-\s()]{6,20}$/, 'Enter a valid phone number'), z.literal(''), z.null()]).optional().transform((v) => v || undefined);
const optionalId = z.union([objectId, z.literal(''), z.null()]).optional().transform((v) => v || undefined);
const dateInput = z.union([z.string(), z.date()]).refine((v) => !Number.isNaN(new Date(v).getTime()), 'Enter a valid date');
const method = z.enum(PAYMENT_METHODS);
const password = z.string().min(8, 'Password must be at least 8 characters').max(100).regex(/[A-Za-z]/, 'Password needs a letter').regex(/\d/, 'Password needs a number');
const gstin = z.union([z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Enter a valid 15-character GSTIN'), z.literal(''), z.null()]).optional().transform((v) => v || undefined);

export const idParams = z.object({ id: objectId });
export const pageQuery = z.object({ page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).optional() });

// ---- auth ----------------------------------------------------------------------------------------------------------
export const registerBody = z.object({ name: requiredText(120, 'Your name'), email: z.email().toLowerCase(), password, shopName: requiredText(120, 'Shop name'), phone });
export const loginBody = z.object({ email: z.email().toLowerCase(), password: z.string().min(1).max(100) });
export const forgotBody = z.object({ email: z.email().toLowerCase() });
export const resetBody = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordBody = z.object({ currentPassword: z.string().min(1).max(100), newPassword: password });
export const profileBody = z.object({ name: requiredText(120, 'Name'), phone });

// ---- shop & settings -----------------------------------------------------------------------------------------------
export const shopBody = z.object({
  name: requiredText(120, 'Shop name'), address: optionalText(400), phone, email: z.union([z.email().toLowerCase(), z.literal(''), z.null()]).optional().transform((v) => v || undefined), gstin,
  timezone: z.string().max(60).optional(),
});
const bool = z.boolean().optional();
export const settingsBody = z.object({
  invoice: z.object({ prefix: z.string().trim().min(1).max(10), orderPrefix: z.string().trim().min(1).max(10), footerNote: text(300), terms: text(600), showLogo: bool, layout: z.enum(['a4', 'thermal']), thermalWidth: z.union([z.literal(58), z.literal(80)]) }).partial().optional(),
  tax: z.object({ enabled: bool, label: z.string().trim().min(1).max(12), defaultRate: z.number().min(0).max(100), mode: z.enum(['exclusive', 'inclusive']) }).partial().optional(),
  language: z.object({ ui: z.enum(['en', 'hi']), voice: z.enum(['hi-IN', 'en-IN']) }).partial().optional(),
  stock: z.object({ allowNegativeStock: bool, defaultMinStock: z.number().min(0).max(100000), updateCostOnPurchase: bool }).partial().optional(),
  orders: z.object({ roundOffTotal: bool, allowCreditSales: bool, allowPriceOverride: bool, allowCancelCompleted: bool, defaultPaymentMethod: method }).partial().optional(),
  notifications: z.object({ lowStock: bool, outOfStock: bool, fastSelling: bool, stockAdjustment: bool, purchaseUpdate: bool, dailySummary: bool, pendingPayment: bool, pendingPaymentDays: z.number().int().min(1).max(365) }).partial().optional(),
});

// ---- catalogue -----------------------------------------------------------------------------------------------------
export const categoryBody = z.object({ name: requiredText(80, 'Category name'), parentId: optionalId, active: bool });

export const productBody = z.object({
  name: requiredText(160, 'Product name'),
  aliases: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  sku: optionalText(60), barcode: optionalText(60),
  categoryId: optionalId, subcategoryId: optionalId, description: optionalText(1000),
  purchasePricePaise: paise.optional(), sellingPricePaise: paise,
  taxRate: z.union([z.number().min(0).max(100), z.null()]).optional(),
  stock: z.number().min(0).max(10_000_000).optional(), // opening stock, only used when creating
  minStock: z.number().min(0).max(10_000_000).optional(),
  unit: z.enum(UNIT_CODES).optional(), supplierId: optionalId, status: z.enum(['active', 'inactive']).optional(), imageUrl: optionalText(300),
});
export const productQuery = pageQuery.extend({
  search: text(100).optional(), category: optionalId, status: z.enum(['active', 'inactive']).optional(),
  stock: z.enum(['low', 'out', 'in']).optional(), sort: text(40).optional(), all: z.coerce.boolean().optional(),
});
export const productBulkBody = z.object({
  ids: z.array(objectId).min(1).max(500),
  action: z.enum(['delete', 'activate', 'deactivate', 'set_category', 'set_min_stock']),
  categoryId: optionalId, minStock: z.number().min(0).max(10_000_000).optional(),
});

// ---- inventory -----------------------------------------------------------------------------------------------------
export const adjustBody = z.object({
  productId: objectId,
  type: z.enum(['stock_in', 'stock_out', 'adjustment', 'damaged', 'wasted']),
  quantity: z.number().min(0).max(10_000_000), // for `adjustment` this is the counted quantity
  reason: z.string().trim().max(300).optional().default(''),
}).superRefine((v, ctx) => {
  if (v.type !== 'adjustment' && v.quantity <= 0) ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'Quantity must be more than zero' });
  if (['adjustment', 'damaged', 'wasted'].includes(v.type) && !v.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Please give a reason' });
});
export const inventoryQuery = pageQuery.extend({ product: optionalId, type: text(30).optional(), from: text(10).optional(), to: text(10).optional() });

// ---- orders --------------------------------------------------------------------------------------------------------
const orderLine = z.object({
  productId: objectId, quantity,
  unitPricePaise: paise.optional(), amountPaise: paise.optional(), // amountPaise = what the line costs in total (voice orders speak this)
});
export const orderBody = z.object({
  clientRequestId: z.string().min(8).max(80).optional(),
  status: z.enum(['completed', 'pending']).optional(),
  source: z.enum(['manual', 'voice']).optional(),
  customerId: optionalId, customerName: optionalText(120), customerPhone: phone,
  items: z.array(orderLine).min(1, 'Add at least one product').max(200),
  discountPaise: paise.optional(), paidPaise: paise.optional(), paymentMethod: method.optional(), notes: optionalText(600),
});
export const orderUpdateBody = orderBody.omit({ clientRequestId: true, status: true, source: true, paidPaise: true, paymentMethod: true });
export const orderDetailsBody = z.object({ customerName: optionalText(120), customerPhone: phone, notes: optionalText(600), paymentMethod: method.optional() });
export const orderCompleteBody = z.object({ customerId: optionalId, customerName: optionalText(120), customerPhone: phone, paidPaise: paise.optional(), paymentMethod: method.optional() });
export const cancelBody = z.object({ reason: z.string().trim().max(300).optional() });
export const returnBody = z.object({
  items: z.array(z.object({ orderItemId: objectId, quantity, resalable: z.boolean(), reason: optionalText(200) })).min(1, 'Choose at least one item to return'),
  reason: optionalText(300), refundMethod: method.optional(),
});
export const orderQuery = pageQuery.extend({
  search: text(100).optional(), status: z.enum(['completed', 'pending', 'cancelled', 'returned', 'partially_returned']).optional(),
  paymentStatus: z.enum(['paid', 'partial', 'unpaid', 'refunded']).optional(), source: z.enum(['manual', 'voice']).optional(),
  customer: optionalId, product: optionalId, from: text(10).optional(), to: text(10).optional(), sort: text(40).optional(),
});

// ---- people --------------------------------------------------------------------------------------------------------
export const customerBody = z.object({ name: requiredText(120, 'Customer name'), phone, address: optionalText(400), notes: optionalText(600), openingBalancePaise: paise.optional() });
export const customerQuery = pageQuery.extend({ search: text(100).optional(), due: z.coerce.boolean().optional(), sort: text(40).optional() });
export const collectBody = z.object({ amountPaise: positivePaise, method: method.optional(), note: optionalText(300) });
export const supplierBody = z.object({
  name: requiredText(120, 'Supplier name'), phone, address: optionalText(400), notes: optionalText(600),
  business: z.object({ contactPerson: optionalText(120), gstin, email: optionalText(160) }).optional(),
});
export const simpleSearch = pageQuery.extend({ search: text(100).optional(), sort: text(40).optional() });

// ---- purchases & expenses ------------------------------------------------------------------------------------------
export const purchaseBody = z.object({
  supplierId: optionalId, supplierName: optionalText(120), supplierInvoice: optionalText(60), date: dateInput.optional(),
  items: z.array(z.object({ productId: objectId, quantity, unitCostPaise: paise })).min(1, 'Add at least one product').max(200),
  paidPaise: paise.optional(), paymentMethod: method.optional(), notes: optionalText(600),
});
export const purchasePaymentBody = z.object({ amountPaise: positivePaise, method: method.optional(), note: optionalText(300) });
export const purchaseQuery = pageQuery.extend({ search: text(100).optional(), supplier: optionalId, status: z.enum(['received', 'cancelled']).optional(), paymentStatus: z.enum(['paid', 'partial', 'unpaid']).optional(), from: text(10).optional(), to: text(10).optional() });
export const expenseBody = z.object({
  category: z.enum(EXPENSE_CATEGORIES), title: requiredText(160, 'Title'), amountPaise: positivePaise, date: dateInput.optional(), paymentMethod: method.optional(), notes: optionalText(600),
});
export const expenseQuery = pageQuery.extend({ category: z.enum(EXPENSE_CATEGORIES).optional(), from: text(10).optional(), to: text(10).optional(), search: text(100).optional() });

// ---- misc ----------------------------------------------------------------------------------------------------------
export const notificationQuery = pageQuery.extend({ unread: z.coerce.boolean().optional(), type: text(30).optional() });
export const reportQuery = z.object({
  range: z.enum(['today', 'yesterday', 'last7', 'last30', 'this_month', 'last_month', 'this_year', 'this_fy', 'custom']).optional(),
  from: text(10).optional(), to: text(10).optional(), view: z.enum(['top', 'least']).optional(), format: z.enum(['xlsx', 'csv']).optional(),
});
export const staffBody = z.object({ name: requiredText(120, 'Name'), email: z.email().toLowerCase(), password, role: z.enum(ROLES.filter((r) => r !== 'owner')), phone });
export const staffUpdateBody = z.object({ name: requiredText(120, 'Name').optional(), role: z.enum(ROLES.filter((r) => r !== 'owner')).optional(), active: z.boolean().optional(), phone });
export const staffPasswordBody = z.object({ password });
export const auditQuery = pageQuery.extend({ action: text(40).optional(), user: optionalId });
