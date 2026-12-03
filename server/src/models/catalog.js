import mongoose from 'mongoose';
import { INVENTORY_TYPES, UNIT_CODES } from '../constants/index.js';
import { Schema, ref, paise, milli, schemaOptions, addQuantityVirtuals } from './helpers.js';

// ---- products ----------------------------------------------------------------------------------------------------
const productSchema = new Schema({
  shop: ref('Shop', { required: true }),
  name: { type: String, required: true, trim: true, maxlength: 160 },
  aliases: [{ type: String, trim: true, maxlength: 80 }], // Hindi / Hinglish names used by voice ordering
  imageUrl: String,
  sku: { type: String, trim: true, maxlength: 60 },
  barcode: { type: String, trim: true, maxlength: 60 },
  category: ref('Category'),
  subcategory: ref('Category'),
  categoryName: { type: String, default: 'Uncategorised' }, // denormalised for fast search and reports
  description: { type: String, maxlength: 1000 },
  purchasePricePaise: paise(),
  sellingPricePaise: paise(),
  taxRate: { type: Number, min: 0, max: 100 }, // when unset the shop default applies
  stockMilli: milli(),
  minStockMilli: milli({ default: 5000 }),
  unit: { type: String, enum: UNIT_CODES, default: 'piece' },
  supplier: ref('Supplier'),
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  isDeleted: { type: Boolean, default: false },
  deletedAt: Date,
}, schemaOptions);
addQuantityVirtuals(productSchema, ['stock', 'minStock']);
productSchema.index({ shop: 1, isDeleted: 1, name: 1 });
productSchema.index({ shop: 1, isDeleted: 1, category: 1 });
productSchema.index({ shop: 1, sku: 1 }, { unique: true, partialFilterExpression: { sku: { $type: 'string' }, isDeleted: false } });
productSchema.index({ shop: 1, barcode: 1 }, { unique: true, partialFilterExpression: { barcode: { $type: 'string' }, isDeleted: false } });
productSchema.virtual('stockStatus').get(function stockStatus() {
  if (this.stockMilli <= 0) return 'out';
  return this.stockMilli <= this.minStockMilli ? 'low' : 'ok';
});

// ---- inventory transactions (the stock ledger: every stock change has exactly one row here) -------------------------
const inventoryTxSchema = new Schema({
  shop: ref('Shop', { required: true }),
  product: ref('Product', { required: true }),
  productName: String,
  unit: String,
  type: { type: String, enum: INVENTORY_TYPES, required: true },
  quantityMilli: milli({ required: true }), // signed: + in, - out
  balanceAfterMilli: milli(),
  unitCostPaise: paise(),
  reference: { kind: String, id: Schema.Types.ObjectId, number: String },
  reason: { type: String, maxlength: 300 },
  user: ref('User'),
}, { ...schemaOptions, collection: 'inventory_transactions' });
addQuantityVirtuals(inventoryTxSchema, ['quantity', 'balanceAfter']);
inventoryTxSchema.index({ shop: 1, product: 1, createdAt: -1 });
inventoryTxSchema.index({ shop: 1, createdAt: -1 });
inventoryTxSchema.index({ shop: 1, type: 1, createdAt: -1 });

// ---- suppliers ---------------------------------------------------------------------------------------------------
const supplierSchema = new Schema({
  shop: ref('Shop', { required: true }),
  name: { type: String, required: true, trim: true, maxlength: 120 },
  phone: { type: String, trim: true, maxlength: 20 },
  address: { type: String, maxlength: 400 },
  business: { contactPerson: String, gstin: { type: String, uppercase: true, trim: true }, email: String },
  notes: { type: String, maxlength: 600 },
  balancePaise: paise(), // what the shop still owes this supplier
  active: { type: Boolean, default: true },
}, { ...schemaOptions, collection: 'suppliers' });
supplierSchema.index({ shop: 1, name: 1 });

// ---- purchases ---------------------------------------------------------------------------------------------------
const purchaseSchema = new Schema({
  shop: ref('Shop', { required: true }),
  purchaseNumber: { type: String, required: true },
  supplier: ref('Supplier'),
  supplierName: String,
  supplierInvoice: { type: String, maxlength: 60 },
  date: { type: Date, default: Date.now },
  subtotalPaise: paise(),
  totalPaise: paise(),
  paidPaise: paise(),
  outstandingPaise: paise(),
  paymentStatus: { type: String, enum: ['paid', 'partial', 'unpaid'], default: 'paid' },
  status: { type: String, enum: ['received', 'cancelled'], default: 'received' },
  notes: { type: String, maxlength: 600 },
  createdBy: ref('User'),
}, { ...schemaOptions, collection: 'purchases' });
purchaseSchema.index({ shop: 1, purchaseNumber: 1 }, { unique: true });
purchaseSchema.index({ shop: 1, date: -1 });
purchaseSchema.index({ shop: 1, supplier: 1, date: -1 });

const purchaseItemSchema = new Schema({
  shop: ref('Shop', { required: true }),
  purchase: ref('Purchase', { required: true, index: true }),
  product: ref('Product', { required: true }),
  name: String,
  unit: String,
  categoryName: String,
  quantityMilli: milli({ required: true }),
  unitCostPaise: paise(),
  amountPaise: paise(),
  date: Date,
  isActive: { type: Boolean, default: true }, // false once the purchase is cancelled
}, { ...schemaOptions, collection: 'purchase_items' });
addQuantityVirtuals(purchaseItemSchema, ['quantity']);
purchaseItemSchema.index({ shop: 1, product: 1, date: -1 });
purchaseItemSchema.index({ shop: 1, date: -1 });

export const Product = mongoose.model('Product', productSchema);
export const InventoryTransaction = mongoose.model('InventoryTransaction', inventoryTxSchema);
export const Supplier = mongoose.model('Supplier', supplierSchema);
export const Purchase = mongoose.model('Purchase', purchaseSchema);
export const PurchaseItem = mongoose.model('PurchaseItem', purchaseItemSchema);
