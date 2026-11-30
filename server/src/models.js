import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const base = { timestamps: true };
const money = { type: Number, min: 0, default: 0 };

const userSchema = new Schema({ name: { type: String, required: true, trim: true }, email: { type: String, required: true, lowercase: true, unique: true, index: true }, passwordHash: { type: String, required: true }, role: { type: String, enum: ['owner', 'manager', 'cashier', 'inventory_manager'], default: 'owner' }, shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true } }, base);
const shopSchema = new Schema({ name: { type: String, default: 'My Shop' }, address: String, phone: String, gstin: String, currency: { type: String, default: 'INR' }, locale: { type: String, default: 'en-IN' }, invoicePrefix: { type: String, default: 'MS' }, invoiceNote: { type: String, default: 'Thank you for shopping with us!' } }, base);
const productSchema = new Schema({ shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true }, name: { type: String, required: true, trim: true }, sku: { type: String, trim: true }, barcode: String, category: { type: String, default: 'General' }, subcategory: String, description: String, imageUrl: String, purchasePricePaise: money, sellingPricePaise: money, stock: { type: Number, min: 0, default: 0 }, minStock: { type: Number, min: 0, default: 5 }, unit: { type: String, default: 'Piece' }, supplier: String, active: { type: Boolean, default: true } }, base);
productSchema.index({ shop: 1, name: 1 });
productSchema.index({ shop: 1, sku: 1 }, { unique: true, partialFilterExpression: { sku: { $type: 'string' } } });
const customerSchema = new Schema({ shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true }, name: { type: String, required: true }, phone: String, address: String, notes: String, balancePaise: money, payments: [{ amountPaise: money, method: String, note: String, receivedAt: { type: Date, default: Date.now } }] }, base);
const supplierSchema = new Schema({ shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true }, name: { type: String, required: true }, phone: String, address: String, notes: String }, base);
const orderSchema = new Schema({ shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true }, orderNumber: { type: String, required: true }, customer: { type: Schema.Types.ObjectId, ref: 'Customer' }, customerName: String, customerPhone: String, items: [{ product: { type: Schema.Types.ObjectId, ref: 'Product' }, name: String, quantity: { type: Number, min: 0.001 }, unit: String, unitPricePaise: money, costPaise: money, amountPaise: money }], subtotalPaise: money, discountPaise: money, taxPaise: money, totalPaise: money, paidPaise: money, paymentMethod: { type: String, default: 'Cash' }, paymentStatus: { type: String, enum: ['paid', 'partial', 'due'], default: 'paid' }, status: { type: String, enum: ['completed', 'cancelled', 'returned'], default: 'completed' }, notes: String }, base);
orderSchema.index({ shop: 1, orderNumber: 1 }, { unique: true });
const inventorySchema = new Schema({ shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true }, product: { type: Schema.Types.ObjectId, ref: 'Product', required: true }, productName: String, type: { type: String, enum: ['opening', 'sale', 'purchase', 'adjustment', 'return', 'damage'], required: true }, quantity: Number, balanceAfter: Number, note: String, reference: String, user: { type: Schema.Types.ObjectId, ref: 'User' } }, base);
const purchaseSchema = new Schema({ shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true }, purchaseNumber: String, supplier: { type: Schema.Types.ObjectId, ref: 'Supplier' }, supplierName: String, items: [{ product: Schema.Types.ObjectId, name: String, quantity: Number, unitCostPaise: money, amountPaise: money }], totalPaise: money, paidPaise: money, date: { type: Date, default: Date.now }, notes: String }, base);
const expenseSchema = new Schema({ shop: { type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true }, title: { type: String, required: true }, category: { type: String, default: 'Other' }, amountPaise: { type: Number, min: 1, required: true }, date: { type: Date, default: Date.now }, notes: String }, base);

export const User = model('User', userSchema);
export const Shop = model('Shop', shopSchema);
export const Product = model('Product', productSchema);
export const Customer = model('Customer', customerSchema);
export const Supplier = model('Supplier', supplierSchema);
export const Order = model('Order', orderSchema);
export const InventoryTransaction = model('InventoryTransaction', inventorySchema);
export const Purchase = model('Purchase', purchaseSchema);
export const Expense = model('Expense', expenseSchema);
