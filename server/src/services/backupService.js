import mongoose from 'mongoose';
import {
  AuditLog, Category, Counter, Customer, CustomerTransaction, Expense, InventoryTransaction, Notification, Order, OrderItem, Payment,
  Product, Purchase, PurchaseItem, ReturnRecord, Setting, Shop, Supplier,
} from '../models/index.js';
import { badRequest } from '../utils/http.js';
import { withTransaction } from '../utils/transaction.js';

// Everything that belongs to one shop. Users are deliberately NOT in a backup (it would contain password hashes).
const COLLECTIONS = {
  settings: Setting, counters: Counter, categories: Category, suppliers: Supplier, products: Product, customers: Customer,
  orders: Order, order_items: OrderItem, returns: ReturnRecord, payments: Payment, customer_transactions: CustomerTransaction,
  purchases: Purchase, purchase_items: PurchaseItem, inventory_transactions: InventoryTransaction, expenses: Expense,
  notifications: Notification, audit_logs: AuditLog,
};
const FORMAT = 'merashop-backup';
const VERSION = 1;

export async function createBackup(shopId) {
  const shop = await Shop.findById(shopId).lean();
  const data = {};
  for (const [name, Model] of Object.entries(COLLECTIONS)) {
    data[name] = encode(await Model.find({ shop: shopId }).lean());
  }
  return { format: FORMAT, version: VERSION, createdAt: new Date().toISOString(), shop: { name: shop?.name }, data };
}

// Ids and dates are written as explicit {$oid} / {$date} markers so restore never has to guess a value's type.
function encode(value) {
  if (value instanceof mongoose.Types.ObjectId) return { $oid: value.toString() };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
  return value;
}

function decode(value) {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 1 && typeof value.$oid === 'string') return new mongoose.Types.ObjectId(value.$oid);
    if (keys.length === 1 && typeof value.$date === 'string') return new Date(value.$date);
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
  }
  return value;
}

/**
 * Replace ALL of this shop's business data with the contents of a backup file, atomically.
 * Staff accounts and the shop profile itself are untouched.
 */
export async function restoreBackup(shopId, backup) {
  if (backup?.format !== FORMAT || backup.version !== VERSION || typeof backup.data !== 'object') {
    throw badRequest('That file is not a MeraShop backup.');
  }
  const counts = {};
  await withTransaction(async (session) => {
    for (const Model of Object.values(COLLECTIONS)) await Model.deleteMany({ shop: shopId }, { session });
    for (const [name, Model] of Object.entries(COLLECTIONS)) {
      const rows = (backup.data[name] || []).map((row) => ({ ...decode(row), shop: shopId }));
      if (rows.length) await Model.collection.insertMany(rows, { session, ordered: true });
      counts[name] = rows.length;
    }
  });
  return counts;
}
