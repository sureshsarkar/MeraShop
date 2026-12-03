import { Notification, Product, Customer, Order, OrderItem, Shop } from '../models/index.js';
import { UNITS, SALE_STATUSES } from '../constants/index.js';
import { getSettings } from './basics.js';
import { fromMilli } from '../utils/qty.js';
import { startOfDay, addDays } from '../utils/tz.js';

const unitLabel = (code) => UNITS[code]?.label || code || '';
const fmtQty = (milli) => String(fromMilli(milli));
const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;

/** Create a notification unless an unread one with the same dedupeKey already exists. */
export async function notify(shop, data) {
  if (data.dedupeKey && await Notification.exists({ shop, dedupeKey: data.dedupeKey, isRead: false })) return null;
  return Notification.create({ shop, ...data });
}

async function resolve(shop, keys) {
  if (keys.length) await Notification.updateMany({ shop, dedupeKey: { $in: keys }, isRead: false }, { isRead: true, readAt: new Date() });
}

/**
 * After stock changed: raise low/out-of-stock alerts, clear alerts for products that are healthy again, and flag fast sellers.
 * Call after the transaction committed. Safe to call with many products.
 */
export async function checkStockAlerts(shop, productIds) {
  if (!productIds?.length) return;
  try {
    const settings = await getSettings(shop);
    const prefs = settings.notifications;
    const products = await Product.find({ _id: { $in: productIds }, shop, isDeleted: false, status: 'active' });
    const healthy = [];
    for (const p of products) {
      const left = `${fmtQty(p.stockMilli)} ${unitLabel(p.unit)}`;
      if (p.stockMilli <= 0) {
        if (prefs.outOfStock) {
          await notify(shop, { type: 'out_of_stock', severity: 'danger', title: 'Out of Stock Alert', message: `${p.name} is out of stock.`, entity: { kind: 'product', id: p._id }, dedupeKey: `out:${p._id}` });
        }
        healthy.push(`low:${p._id}`);
      } else if (p.stockMilli <= p.minStockMilli) {
        if (prefs.lowStock) {
          await notify(shop, { type: 'low_stock', severity: 'warning', title: 'Low Stock Alert', message: `Low Stock Alert: ${p.name} has only ${left} remaining.`, entity: { kind: 'product', id: p._id }, dedupeKey: `low:${p._id}` });
        }
        healthy.push(`out:${p._id}`);
      } else {
        healthy.push(`low:${p._id}`, `out:${p._id}`);
      }
    }
    await resolve(shop, healthy);
    if (prefs.fastSelling) await checkFastSelling(shop, products);
  } catch (error) {
    console.error('[notifications] stock alert check failed:', error.message);
  }
}

// A product is "fast selling" when the last 7 days' sales already exceed what is left on the shelf.
async function checkFastSelling(shop, products) {
  const since = addDays(new Date(), -7, 'Asia/Kolkata');
  const sold = await OrderItem.aggregate([
    { $match: { shop, product: { $in: products.map((p) => p._id) }, countsAsSale: true, orderedAt: { $gte: since } } },
    { $group: { _id: '$product', qty: { $sum: { $subtract: ['$quantityMilli', '$returnedQtyMilli'] } } } },
  ]);
  const soldBy = new Map(sold.map((s) => [String(s._id), s.qty]));
  const day = startOfDay(new Date(), 'Asia/Kolkata').toISOString().slice(0, 10);
  for (const p of products) {
    const qty = soldBy.get(String(p._id)) || 0;
    if (qty >= 5000 && qty > p.stockMilli && p.stockMilli > 0) {
      await notify(shop, { type: 'fast_selling', severity: 'info', title: 'Fast Selling Product', message: `${p.name} is selling fast: ${fmtQty(qty)} ${unitLabel(p.unit)} sold in 7 days, ${fmtQty(p.stockMilli)} left.`, entity: { kind: 'product', id: p._id }, dedupeKey: `fast:${p._id}:${day}` });
    }
  }
}

export async function notifyStockAdjustment(shop, product, deltaMilli, type, reason) {
  const prefs = (await getSettings(shop)).notifications;
  if (!prefs.stockAdjustment) return;
  const sign = deltaMilli > 0 ? '+' : '';
  await Notification.create({
    shop, type: 'stock_adjustment', severity: 'info', title: 'Stock Adjustment',
    message: `${product.name}: ${sign}${fmtQty(deltaMilli)} ${unitLabel(product.unit)} (${type.replace('_', ' ')})${reason ? ` – ${reason}` : ''}. Now ${fmtQty(product.stockMilli)} ${unitLabel(product.unit)}.`,
    entity: { kind: 'product', id: product._id },
  });
}

export async function notifyPurchase(shop, purchase, text) {
  const prefs = (await getSettings(shop)).notifications;
  if (!prefs.purchaseUpdate) return;
  await Notification.create({
    shop, type: 'purchase_update', severity: 'success', title: 'Purchase Update',
    message: text || `Purchase ${purchase.purchaseNumber} of ${rupees(purchase.totalPaise)} recorded; stock updated.`,
    entity: { kind: 'purchase', id: purchase._id },
  });
}

const lastRefresh = new Map();

/**
 * Lazily create time-based notifications (yesterday's sales summary, overdue customer payments).
 * Throttled to once every few minutes per shop; called when notifications or the dashboard are opened.
 */
export async function refreshPeriodicNotifications(shop) {
  const key = String(shop);
  if (Date.now() - (lastRefresh.get(key) || 0) < 5 * 60 * 1000) return;
  lastRefresh.set(key, Date.now());
  try {
    const [shopDoc, settings] = await Promise.all([Shop.findById(shop).select('timezone'), getSettings(shop)]);
    const tz = shopDoc?.timezone || 'Asia/Kolkata';
    const prefs = settings.notifications;

    if (prefs.dailySummary) {
      const todayStart = startOfDay(new Date(), tz);
      const yesterdayStart = addDays(new Date(), -1, tz);
      const [row] = await Order.aggregate([
        { $match: { shop, status: { $in: SALE_STATUSES }, orderedAt: { $gte: yesterdayStart, $lt: todayStart } } },
        { $group: { _id: null, orders: { $sum: 1 }, sales: { $sum: { $subtract: ['$totalPaise', '$returnedPaise'] } } } },
      ]);
      if (row) {
        const day = yesterdayStart.toISOString().slice(0, 10);
        await notify(shop, { type: 'daily_summary', severity: 'info', title: 'Daily Sales Summary', message: `Yesterday: ${row.orders} order${row.orders === 1 ? '' : 's'}, sales ${rupees(row.sales)}.`, dedupeKey: `daily:${day}` });
      }
    }

    if (prefs.pendingPayment) {
      const cutoff = addDays(new Date(), -prefs.pendingPaymentDays, tz);
      const overdue = await Order.aggregate([
        { $match: { shop, status: { $in: SALE_STATUSES }, balanceDuePaise: { $gt: 0 }, orderedAt: { $lt: cutoff }, customer: { $ne: null } } },
        { $group: { _id: '$customer', due: { $sum: '$balanceDuePaise' } } },
        { $limit: 50 },
      ]);
      const names = new Map((await Customer.find({ _id: { $in: overdue.map((o) => o._id) } }).select('name')).map((c) => [String(c._id), c.name]));
      const week = `${startOfDay(new Date(), tz).toISOString().slice(0, 7)}-w${Math.floor(new Date().getDate() / 7)}`;
      for (const o of overdue) {
        await notify(shop, { type: 'pending_payment', severity: 'warning', title: 'Pending Customer Payment', message: `${names.get(String(o._id)) || 'A customer'} owes ${rupees(o.due)} for more than ${prefs.pendingPaymentDays} days.`, entity: { kind: 'customer', id: o._id }, dedupeKey: `due:${o._id}:${week}` });
      }
    }
  } catch (error) {
    console.error('[notifications] periodic refresh failed:', error.message);
  }
}

