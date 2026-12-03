import mongoose from 'mongoose';
import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES, EXPENSE_CATEGORIES, NOTIFICATION_TYPES } from '../constants/index.js';
import { Schema, ref, paise, milli, schemaOptions, addQuantityVirtuals } from './helpers.js';

// ---- customers (with a running udhaar / credit balance) -----------------------------------------------------------
const customerSchema = new Schema({
  shop: ref('Shop', { required: true }),
  name: { type: String, required: true, trim: true, maxlength: 120 },
  phone: { type: String, trim: true, maxlength: 20 },
  address: { type: String, maxlength: 400 },
  notes: { type: String, maxlength: 600 },
  balancePaise: paise(), // outstanding udhaar
  totalOrders: { type: Number, default: 0 },
  totalPurchasePaise: paise(),
  totalPaidPaise: paise(),
  lastOrderAt: Date,
  active: { type: Boolean, default: true },
}, { ...schemaOptions, collection: 'customers' });
customerSchema.index({ shop: 1, name: 1 });
customerSchema.index({ shop: 1, phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' }, active: true } });
customerSchema.index({ shop: 1, balancePaise: -1 });

// ---- customer ledger (khata) -------------------------------------------------------------------------------------
const customerTxSchema = new Schema({
  shop: ref('Shop', { required: true }),
  customer: ref('Customer', { required: true }),
  type: { type: String, enum: ['opening_balance', 'sale', 'payment', 'return', 'cancel', 'refund', 'adjustment'], required: true },
  amountPaise: { type: Number, required: true }, // signed: + customer owes more, - customer owes less
  balanceAfterPaise: { type: Number, required: true },
  order: ref('Order'),
  orderNumber: String,
  note: String,
  date: { type: Date, default: Date.now },
  user: ref('User'),
}, { ...schemaOptions, collection: 'customer_transactions' });
customerTxSchema.index({ shop: 1, customer: 1, date: -1, _id: -1 });

// ---- orders ------------------------------------------------------------------------------------------------------
const orderSchema = new Schema({
  shop: ref('Shop', { required: true }),
  orderNumber: { type: String, required: true },
  invoiceNumber: String,
  status: { type: String, enum: ORDER_STATUSES, default: 'completed' },
  source: { type: String, enum: ['manual', 'voice'], default: 'manual' },
  customer: ref('Customer'),
  customerName: { type: String, trim: true, maxlength: 120 },
  customerPhone: { type: String, trim: true, maxlength: 20 },
  itemCount: { type: Number, default: 0 },
  subtotalPaise: paise(),
  discountPaise: paise(),
  taxablePaise: paise(),
  taxPaise: paise(),
  roundOffPaise: { type: Number, default: 0 },
  totalPaise: paise(),
  taxMode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
  paidPaise: paise(), // money received (sale time + later udhaar collections)
  refundedPaise: paise(), // cash handed back (returns, cancellations)
  returnedPaise: paise(), // value of returned goods
  balanceDuePaise: paise(), // = total - returned - (paid - refunded); kept in step by the services
  paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'cash' },
  paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'paid' },
  notes: { type: String, maxlength: 600 },
  stockDeducted: { type: Boolean, default: false }, // guard: stock is deducted exactly once per order
  clientRequestId: String, // idempotency key, so a double-tap or retry cannot create two orders
  orderedAt: { type: Date, default: Date.now },
  completedAt: Date,
  cancelledAt: Date,
  cancelReason: String,
  shopSnapshot: { name: String, address: String, phone: String, gstin: String, logoUrl: String },
  createdBy: ref('User'),
}, { ...schemaOptions, collection: 'orders' });
orderSchema.index({ shop: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ shop: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } });
orderSchema.index({ shop: 1, orderedAt: -1 });
orderSchema.index({ shop: 1, status: 1, orderedAt: -1 });
orderSchema.index({ shop: 1, customer: 1, orderedAt: -1 });
orderSchema.index({ shop: 1, balanceDuePaise: 1 });

// ---- order items (price, cost and tax are SNAPSHOTS: editing a product never changes an old invoice) -----------------
const orderItemSchema = new Schema({
  shop: ref('Shop', { required: true }),
  order: ref('Order', { required: true, index: true }),
  product: ref('Product', { required: true }),
  name: { type: String, required: true },
  sku: String,
  unit: String,
  categoryName: String,
  quantityMilli: milli({ required: true }),
  unitPricePaise: paise(),
  costPaise: paise(), // purchase cost per unit at time of sale (for profit)
  amountPaise: paise(), // before discount and tax
  discountPaise: paise(),
  taxRate: { type: Number, default: 0 },
  taxPaise: paise(),
  totalPaise: paise(), // payable for this line (after discount, with tax)
  returnedQtyMilli: milli(),
  restockedQtyMilli: milli(), // part of the returned quantity that went back on the shelf
  returnedPaise: paise(),
  orderedAt: Date,
  countsAsSale: { type: Boolean, default: false }, // true while the order is a real sale (not pending / cancelled)
}, { ...schemaOptions, collection: 'order_items' });
addQuantityVirtuals(orderItemSchema, ['quantity', 'returnedQty', 'restockedQty']);
orderItemSchema.index({ shop: 1, countsAsSale: 1, orderedAt: -1 });
orderItemSchema.index({ shop: 1, product: 1, countsAsSale: 1, orderedAt: -1 });

// ---- payments (every rupee in or out) ----------------------------------------------------------------------------
const paymentSchema = new Schema({
  shop: ref('Shop', { required: true }),
  kind: { type: String, enum: ['sale', 'collection', 'refund', 'supplier'], required: true },
  direction: { type: String, enum: ['in', 'out'], required: true },
  amountPaise: paise({ required: true }),
  method: { type: String, enum: PAYMENT_METHODS, default: 'cash' },
  order: ref('Order'),
  customer: ref('Customer'),
  purchase: ref('Purchase'),
  supplier: ref('Supplier'),
  allocations: [{ order: ref('Order'), orderNumber: String, amountPaise: paise() }],
  note: String,
  paidAt: { type: Date, default: Date.now },
  user: ref('User'),
}, { ...schemaOptions, collection: 'payments' });
paymentSchema.index({ shop: 1, paidAt: -1 });
paymentSchema.index({ shop: 1, customer: 1, paidAt: -1 });
paymentSchema.index({ shop: 1, supplier: 1, paidAt: -1 });

// ---- returns -----------------------------------------------------------------------------------------------------
const returnSchema = new Schema({
  shop: ref('Shop', { required: true }),
  returnNumber: { type: String, required: true },
  order: ref('Order', { required: true }),
  orderNumber: String,
  customer: ref('Customer'),
  items: [{
    orderItem: ref('OrderItem'),
    product: ref('Product'),
    name: String,
    unit: String,
    quantityMilli: milli(),
    refundPaise: paise(),
    resalable: Boolean,
    reason: String,
  }],
  refundPaise: paise(), // value of the goods returned
  reducedDuePaise: paise(), // part of it that just cancelled out unpaid udhaar
  cashRefundPaise: paise(), // part of it handed back in cash / UPI
  refundMethod: { type: String, enum: PAYMENT_METHODS, default: 'cash' },
  reason: { type: String, maxlength: 300 },
  createdBy: ref('User'),
}, { ...schemaOptions, collection: 'returns' });
returnSchema.index({ shop: 1, returnNumber: 1 }, { unique: true });
returnSchema.index({ shop: 1, order: 1 });
returnSchema.index({ shop: 1, createdAt: -1 });

// ---- expenses ----------------------------------------------------------------------------------------------------
const expenseSchema = new Schema({
  shop: ref('Shop', { required: true }),
  category: { type: String, enum: EXPENSE_CATEGORIES, default: 'Other Expenses' },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  amountPaise: paise({ required: true, min: 1 }),
  date: { type: Date, default: Date.now },
  paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'cash' },
  notes: { type: String, maxlength: 600 },
  createdBy: ref('User'),
}, { ...schemaOptions, collection: 'expenses' });
expenseSchema.index({ shop: 1, date: -1 });
expenseSchema.index({ shop: 1, category: 1, date: -1 });

// ---- notifications -----------------------------------------------------------------------------------------------
const notificationSchema = new Schema({
  shop: ref('Shop', { required: true }),
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  severity: { type: String, enum: ['info', 'success', 'warning', 'danger'], default: 'info' },
  title: { type: String, required: true },
  message: String,
  entity: { kind: String, id: Schema.Types.ObjectId },
  dedupeKey: String,
  isRead: { type: Boolean, default: false },
  readAt: Date,
}, { ...schemaOptions, collection: 'notifications' });
notificationSchema.index({ shop: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ shop: 1, dedupeKey: 1, isRead: 1 });

export const Customer = mongoose.model('Customer', customerSchema);
export const CustomerTransaction = mongoose.model('CustomerTransaction', customerTxSchema);
export const Order = mongoose.model('Order', orderSchema);
export const OrderItem = mongoose.model('OrderItem', orderItemSchema);
export const Payment = mongoose.model('Payment', paymentSchema);
export const ReturnRecord = mongoose.model('Return', returnSchema);
export const Expense = mongoose.model('Expense', expenseSchema);
export const Notification = mongoose.model('Notification', notificationSchema);
