import mongoose from 'mongoose';
import { ROLES, DEFAULT_TIMEZONE } from '../constants/index.js';
import { Schema, ref, schemaOptions } from './helpers.js';

// ---- shops -------------------------------------------------------------------------------------------------------
const shopSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  logoUrl: String,
  address: { type: String, trim: true, maxlength: 400 },
  phone: { type: String, trim: true, maxlength: 20 },
  email: { type: String, trim: true, lowercase: true, maxlength: 160 },
  gstin: { type: String, trim: true, uppercase: true, maxlength: 20 },
  owner: ref('User'),
  timezone: { type: String, default: DEFAULT_TIMEZONE },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
}, { ...schemaOptions, collection: 'shops' });

// ---- users -------------------------------------------------------------------------------------------------------
const userSchema = new Schema({
  shop: ref('Shop', { required: true, index: true }),
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  phone: { type: String, trim: true, maxlength: 20 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, default: 'owner' },
  active: { type: Boolean, default: true },
  tokenVersion: { type: Number, default: 0 }, // bumped on password change/reset so old JWTs stop working
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpires: { type: Date, select: false },
  lastLoginAt: Date,
}, { ...schemaOptions, collection: 'users' });

// ---- settings (one document per shop) ----------------------------------------------------------------------------
const settingSchema = new Schema({
  shop: ref('Shop', { required: true, unique: true }),
  invoice: {
    prefix: { type: String, default: 'INV', trim: true, maxlength: 10 },
    orderPrefix: { type: String, default: 'ORD', trim: true, maxlength: 10 },
    footerNote: { type: String, default: 'Thank you for shopping with us! Visit again.', maxlength: 300 },
    terms: { type: String, default: '', maxlength: 600 },
    showLogo: { type: Boolean, default: true },
    layout: { type: String, enum: ['a4', 'thermal'], default: 'thermal' },
    thermalWidth: { type: Number, enum: [58, 80], default: 80 },
  },
  tax: {
    enabled: { type: Boolean, default: false },
    label: { type: String, default: 'GST', maxlength: 12 },
    defaultRate: { type: Number, default: 0, min: 0, max: 100 },
    mode: { type: String, enum: ['exclusive', 'inclusive'], default: 'exclusive' },
  },
  currency: {
    code: { type: String, default: 'INR' },
    symbol: { type: String, default: '₹' },
  },
  language: {
    ui: { type: String, enum: ['en', 'hi'], default: 'en' },
    voice: { type: String, enum: ['hi-IN', 'en-IN'], default: 'hi-IN' },
  },
  stock: {
    allowNegativeStock: { type: Boolean, default: false },
    defaultMinStock: { type: Number, default: 5, min: 0 },
    updateCostOnPurchase: { type: Boolean, default: true },
  },
  orders: {
    roundOffTotal: { type: Boolean, default: false },
    allowCreditSales: { type: Boolean, default: true },
    allowPriceOverride: { type: Boolean, default: true },
    allowCancelCompleted: { type: Boolean, default: true },
    defaultPaymentMethod: { type: String, default: 'cash' },
  },
  notifications: {
    lowStock: { type: Boolean, default: true },
    outOfStock: { type: Boolean, default: true },
    fastSelling: { type: Boolean, default: true },
    stockAdjustment: { type: Boolean, default: true },
    purchaseUpdate: { type: Boolean, default: true },
    dailySummary: { type: Boolean, default: true },
    pendingPayment: { type: Boolean, default: true },
    pendingPaymentDays: { type: Number, default: 7, min: 1 },
  },
}, { ...schemaOptions, collection: 'settings' });

// ---- counters (atomic, per-shop running numbers: orders, invoices, purchases ...) ---------------------------------
const counterSchema = new Schema({
  shop: ref('Shop', { required: true }),
  key: { type: String, required: true },
  seq: { type: Number, default: 0 },
}, { collection: 'counters' });
counterSchema.index({ shop: 1, key: 1 }, { unique: true });

// ---- categories (a subcategory is a category with a parent) ------------------------------------------------------
const categorySchema = new Schema({
  shop: ref('Shop', { required: true }),
  name: { type: String, required: true, trim: true, maxlength: 80 },
  nameKey: { type: String, required: true },
  parent: ref('Category', { default: null }),
  active: { type: Boolean, default: true },
}, { ...schemaOptions, collection: 'categories' });
categorySchema.index({ shop: 1, parent: 1, nameKey: 1 }, { unique: true });
categorySchema.pre('validate', function setKey(next) {
  this.nameKey = (this.name || '').trim().toLowerCase();
  next();
});

// ---- audit logs --------------------------------------------------------------------------------------------------
const auditSchema = new Schema({
  shop: ref('Shop', { required: true }),
  user: ref('User'),
  userName: String,
  action: { type: String, required: true },
  entity: String,
  entityId: String,
  summary: String,
  meta: Schema.Types.Mixed,
  ip: String,
}, { timestamps: { createdAt: true, updatedAt: false }, toJSON: schemaOptions.toJSON, collection: 'audit_logs' });
auditSchema.index({ shop: 1, createdAt: -1 });

export const Shop = mongoose.model('Shop', shopSchema);
export const User = mongoose.model('User', userSchema);
export const Setting = mongoose.model('Setting', settingSchema);
export const Counter = mongoose.model('Counter', counterSchema);
export const Category = mongoose.model('Category', categorySchema);
export const AuditLog = mongoose.model('AuditLog', auditSchema);
