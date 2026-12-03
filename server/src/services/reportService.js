import { Customer, Expense, InventoryTransaction, Order, OrderItem, Product, Purchase } from '../models/index.js';
import { SALE_STATUSES, UNITS } from '../constants/index.js';
import { addDays, resolveRange, zonedParts, zonedMidnight } from '../utils/tz.js';

// -------------------------------------------------------------------------------------------------------------------
// Every figure below is aggregated from real order / purchase / expense / inventory records. Money = integer paise.
//   Sales (incl. tax)     = order total - returned value
//   Net revenue (ex tax)  = line totals less tax, scaled down for returned quantities
//   Gross profit          = net revenue - cost of goods sold (COGS)
//   Net profit            = gross profit - expenses - stock written off (damaged / wasted)
// -------------------------------------------------------------------------------------------------------------------

const kept = { $subtract: ['$quantityMilli', '$returnedQtyMilli'] };
const netExTax = { $round: [{ $multiply: [{ $subtract: ['$totalPaise', '$taxPaise'] }, { $divide: [kept, '$quantityMilli'] }] }, 0] };
const cogsOf = { $round: [{ $divide: [{ $multiply: ['$costPaise', { $subtract: ['$quantityMilli', '$restockedQtyMilli'] }] }, 1000] }, 0] };
const netOrder = { $subtract: ['$totalPaise', '$returnedPaise'] };

const orderMatch = (shop, from, to) => ({ shop, status: { $in: SALE_STATUSES }, orderedAt: { $gte: from, $lt: to } });
const itemMatch = (shop, from, to) => ({ shop, countsAsSale: true, orderedAt: { $gte: from, $lt: to } });
const growth = (current, previous) => (previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : null);
const unitLabel = (code) => UNITS[code]?.label || code || '';
const qty = (milli) => (milli || 0) / 1000;

export async function orderTotals(shop, from, to) {
  const [row] = await Order.aggregate([
    { $match: orderMatch(shop, from, to) },
    { $group: { _id: null, orders: { $sum: 1 }, salesPaise: { $sum: netOrder }, discountPaise: { $sum: '$discountPaise' }, taxPaise: { $sum: '$taxPaise' }, returnsPaise: { $sum: '$returnedPaise' } } },
  ]);
  return row || { orders: 0, salesPaise: 0, discountPaise: 0, taxPaise: 0, returnsPaise: 0 };
}

async function itemTotals(shop, from, to) {
  const [row] = await OrderItem.aggregate([
    { $match: itemMatch(shop, from, to) },
    { $group: { _id: null, unitsMilli: { $sum: kept }, revenuePaise: { $sum: netExTax }, cogsPaise: { $sum: cogsOf } } },
  ]);
  return row || { unitsMilli: 0, revenuePaise: 0, cogsPaise: 0 };
}

async function sumExpenses(shop, from, to) {
  const [row] = await Expense.aggregate([{ $match: { shop, date: { $gte: from, $lt: to } } }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]);
  return row?.total || 0;
}

async function writeOffs(shop, from, to) {
  const rows = await InventoryTransaction.aggregate([
    { $match: { shop, type: { $in: ['damaged', 'wasted'] }, createdAt: { $gte: from, $lt: to } } },
    { $group: { _id: '$type', costPaise: { $sum: { $round: [{ $divide: [{ $multiply: [{ $multiply: ['$quantityMilli', -1] }, '$unitCostPaise'] }, 1000] }, 0] } } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id, r.costPaise]));
}

// ---- time series -----------------------------------------------------------------------------------------------------
const FORMATS = { hour: '%Y-%m-%d %H:00', day: '%Y-%m-%d', month: '%Y-%m' };
const pad = (n) => String(n).padStart(2, '0');

function bucketKeys(from, to, groupBy, tz) {
  const keys = [];
  if (groupBy === 'hour') {
    const p = zonedParts(from, tz);
    for (let h = 0; h < 24; h += 1) keys.push(`${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(h)}:00`);
  } else if (groupBy === 'month') {
    const p = zonedParts(from, tz);
    const end = zonedParts(new Date(to.getTime() - 1), tz);
    for (let y = p.year, m = p.month; y < end.year || (y === end.year && m <= end.month); m += 1) {
      if (m > 12) { m = 1; y += 1; }
      keys.push(`${y}-${pad(m)}`);
      if (y === end.year && m === end.month) break;
    }
  } else {
    for (let d = from; d < to; d = addDays(d, 1, tz)) {
      const p = zonedParts(d, tz);
      keys.push(`${p.year}-${pad(p.month)}-${pad(p.day)}`);
    }
  }
  return keys;
}

async function series(Model, match, dateField, valueExpr, opts) {
  const { from, to, groupBy } = opts;
  const tz = opts.tz || opts.timeZone || 'Asia/Kolkata';
  const rows = await Model.aggregate([
    { $match: match },
    { $group: { _id: { $dateToString: { format: FORMATS[groupBy], date: `$${dateField}`, timezone: tz } }, value: { $sum: valueExpr }, count: { $sum: 1 } } },
  ]);
  const byKey = new Map(rows.map((r) => [r._id, r]));
  return bucketKeys(from, to, groupBy, tz).map((key) => ({ key, valuePaise: byKey.get(key)?.value || 0, count: byKey.get(key)?.count || 0 }));
}

export const salesSeries = (shop, range, groupBy) =>
  series(Order, orderMatch(shop, range.from, range.to), 'orderedAt', netOrder, { ...range, groupBy })
    .then((rows) => rows.map((r) => ({ key: r.key, salesPaise: r.valuePaise, orders: r.count })));

// ---- report builders: each returns { title, summary, columns, rows, chart } -------------------------------------------
const money = (key, label) => ({ key, label, type: 'money' });
const text = (key, label) => ({ key, label, type: 'text' });
const num = (key, label) => ({ key, label, type: 'number' });
const pct = (key, label) => ({ key, label, type: 'percent' });
const dateCol = (key, label) => ({ key, label, type: 'date' });

async function salesReport(shop, range) {
  const groupBy = range.to - range.from > 100 * 86400000 ? 'month' : 'day';
  const [cur, prev, items, points] = await Promise.all([
    orderTotals(shop, range.from, range.to), orderTotals(shop, range.prevFrom, range.prevTo), itemTotals(shop, range.from, range.to),
    salesSeries(shop, range, groupBy),
  ]);
  return {
    title: `Sales report · ${range.label}`,
    summary: {
      salesPaise: cur.salesPaise, orders: cur.orders, unitsSold: qty(items.unitsMilli), averageOrderPaise: cur.orders ? Math.round(cur.salesPaise / cur.orders) : 0,
      discountPaise: cur.discountPaise, taxPaise: cur.taxPaise, returnsPaise: cur.returnsPaise, previousSalesPaise: prev.salesPaise, growthPct: growth(cur.salesPaise, prev.salesPaise),
    },
    columns: [text('key', groupBy === 'month' ? 'Month' : 'Date'), num('orders', 'Orders'), money('salesPaise', 'Sales')],
    rows: points,
    chart: { type: 'area', x: 'key', series: [{ key: 'salesPaise', label: 'Sales', money: true }], groupBy },
  };
}

async function productSales(shop, range) {
  const rows = await OrderItem.aggregate([
    { $match: itemMatch(shop, range.from, range.to) },
    { $group: { _id: '$product', name: { $last: '$name' }, unit: { $last: '$unit' }, categoryName: { $last: '$categoryName' }, qtyMilli: { $sum: kept }, revenuePaise: { $sum: netExTax }, cogsPaise: { $sum: cogsOf }, orders: { $addToSet: '$order' } } },
    { $project: { name: 1, unit: 1, categoryName: 1, qtyMilli: 1, revenuePaise: 1, cogsPaise: 1, orders: { $size: '$orders' } } },
  ]);
  return rows.map((r) => ({ productId: r._id, name: r.name, category: r.categoryName, unit: unitLabel(r.unit), quantity: qty(r.qtyMilli), orders: r.orders, revenuePaise: r.revenuePaise, profitPaise: r.revenuePaise - r.cogsPaise }));
}

async function productsReport(shop, range, { view = 'top' } = {}) {
  const sold = await productSales(shop, range);
  let rows = sold;
  if (view === 'least') {
    const products = await Product.find({ shop, isDeleted: false, status: 'active' }).select('name unit categoryName stockMilli').limit(5000);
    const soldIds = new Map(sold.map((s) => [String(s.productId), s]));
    rows = products.map((p) => soldIds.get(String(p._id)) || { productId: p._id, name: p.name, category: p.categoryName, unit: unitLabel(p.unit), quantity: 0, orders: 0, revenuePaise: 0, profitPaise: 0 });
    rows.sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));
  } else {
    rows.sort((a, b) => b.quantity - a.quantity || b.revenuePaise - a.revenuePaise);
  }
  return {
    title: `${view === 'least' ? 'Least selling' : 'Product-wise / top selling'} · ${range.label}`,
    summary: { products: rows.length, revenuePaise: rows.reduce((n, r) => n + r.revenuePaise, 0), profitPaise: rows.reduce((n, r) => n + r.profitPaise, 0) },
    columns: [text('name', 'Product'), text('category', 'Category'), num('quantity', 'Qty sold'), text('unit', 'Unit'), num('orders', 'Orders'), money('revenuePaise', 'Revenue (ex tax)'), money('profitPaise', 'Gross profit')],
    rows: rows.slice(0, 500),
    chart: { type: 'bar', x: 'name', series: [{ key: 'quantity', label: 'Qty sold' }], limit: 10 },
  };
}

async function categoriesReport(shop, range) {
  const rows = await OrderItem.aggregate([
    { $match: itemMatch(shop, range.from, range.to) },
    { $group: { _id: '$categoryName', qtyMilli: { $sum: kept }, revenuePaise: { $sum: netExTax }, cogsPaise: { $sum: cogsOf }, items: { $sum: 1 } } },
    { $sort: { revenuePaise: -1 } },
  ]);
  const total = rows.reduce((n, r) => n + r.revenuePaise, 0);
  const data = rows.map((r) => ({ category: r._id || 'Uncategorised', items: r.items, revenuePaise: r.revenuePaise, profitPaise: r.revenuePaise - r.cogsPaise, sharePct: total ? Math.round((r.revenuePaise / total) * 1000) / 10 : 0 }));
  return {
    title: `Category-wise sales · ${range.label}`,
    summary: { categories: data.length, revenuePaise: total },
    columns: [text('category', 'Category'), num('items', 'Line items'), money('revenuePaise', 'Revenue (ex tax)'), money('profitPaise', 'Gross profit'), pct('sharePct', 'Share')],
    rows: data,
    chart: { type: 'pie', x: 'category', series: [{ key: 'revenuePaise', label: 'Revenue', money: true }] },
  };
}

async function purchasesReport(shop, range) {
  const match = { shop, status: 'received', date: { $gte: range.from, $lt: range.to } };
  const [purchases, points] = await Promise.all([
    Purchase.find(match).sort({ date: -1 }).limit(1000),
    series(Purchase, match, 'date', '$totalPaise', { ...range, groupBy: range.to - range.from > 100 * 86400000 ? 'month' : 'day' }),
  ]);
  return {
    title: `Purchase report · ${range.label}`,
    summary: {
      purchases: purchases.length, totalPaise: purchases.reduce((n, p) => n + p.totalPaise, 0), paidPaise: purchases.reduce((n, p) => n + p.paidPaise, 0), outstandingPaise: purchases.reduce((n, p) => n + p.outstandingPaise, 0),
    },
    columns: [dateCol('date', 'Date'), text('purchaseNumber', 'Purchase'), text('supplierName', 'Supplier'), money('totalPaise', 'Total'), money('paidPaise', 'Paid'), money('outstandingPaise', 'Due')],
    rows: purchases.map((p) => p.toJSON()),
    chart: { type: 'bar', x: 'key', series: [{ key: 'valuePaise', label: 'Purchases', money: true }], data: points },
  };
}

async function expensesReport(shop, range) {
  const match = { shop, date: { $gte: range.from, $lt: range.to } };
  const [expenses, byCategory, points] = await Promise.all([
    Expense.find(match).sort({ date: -1 }).limit(1000),
    Expense.aggregate([{ $match: match }, { $group: { _id: '$category', totalPaise: { $sum: '$amountPaise' }, count: { $sum: 1 } } }, { $sort: { totalPaise: -1 } }]),
    series(Expense, match, 'date', '$amountPaise', { ...range, groupBy: range.to - range.from > 100 * 86400000 ? 'month' : 'day' }),
  ]);
  return {
    title: `Expense report · ${range.label}`,
    summary: { totalPaise: byCategory.reduce((n, c) => n + c.totalPaise, 0), count: expenses.length, byCategory: byCategory.map((c) => ({ category: c._id, totalPaise: c.totalPaise, count: c.count })) },
    columns: [dateCol('date', 'Date'), text('category', 'Category'), text('title', 'Expense'), money('amountPaise', 'Amount')],
    rows: expenses.map((e) => e.toJSON()),
    chart: { type: 'bar', x: 'key', series: [{ key: 'valuePaise', label: 'Expenses', money: true }], data: points },
  };
}

async function inventoryReport(shop, range) {
  const products = await Product.find({ shop, isDeleted: false }).sort({ name: 1 }).limit(5000);
  const rows = products.map((p) => ({
    name: p.name, category: p.categoryName, unit: unitLabel(p.unit), stock: qty(p.stockMilli), minStock: qty(p.minStockMilli),
    costPaise: p.purchasePricePaise, valuePaise: Math.round((p.purchasePricePaise * p.stockMilli) / 1000),
    retailValuePaise: Math.round((p.sellingPricePaise * p.stockMilli) / 1000), status: p.stockMilli <= 0 ? 'Out of stock' : p.stockMilli <= p.minStockMilli ? 'Low' : 'OK',
  }));
  const writeOff = await writeOffs(shop, range.from, range.to);
  return {
    title: 'Inventory report (current stock)',
    summary: {
      products: rows.length, stockValuePaise: rows.reduce((n, r) => n + r.valuePaise, 0), retailValuePaise: rows.reduce((n, r) => n + r.retailValuePaise, 0),
      lowStock: rows.filter((r) => r.status === 'Low').length, outOfStock: rows.filter((r) => r.status === 'Out of stock').length,
      damagedCostPaise: writeOff.damaged || 0, wastedCostPaise: writeOff.wasted || 0,
    },
    columns: [text('name', 'Product'), text('category', 'Category'), num('stock', 'Stock'), text('unit', 'Unit'), num('minStock', 'Min'), money('costPaise', 'Cost'), money('valuePaise', 'Stock value'), text('status', 'Status')],
    rows,
    chart: null,
  };
}

async function profitReport(shop, range) {
  const [items, expenses, off, orders] = await Promise.all([itemTotals(shop, range.from, range.to), sumExpenses(shop, range.from, range.to), writeOffs(shop, range.from, range.to), orderTotals(shop, range.from, range.to)]);
  const grossPaise = items.revenuePaise - items.cogsPaise;
  const otherCostsPaise = (off.damaged || 0) + (off.wasted || 0);
  const netPaise = grossPaise - expenses - otherCostsPaise;
  const rows = [
    { line: 'Total sales (incl. tax, after returns)', amountPaise: orders.salesPaise, note: 'What customers paid / owe' },
    { line: 'Net revenue (excl. tax)', amountPaise: items.revenuePaise, note: 'Revenue' },
    { line: 'Cost of goods sold', amountPaise: -items.cogsPaise, note: 'Purchase cost of items sold' },
    { line: 'Gross profit', amountPaise: grossPaise, note: 'Revenue - cost of goods sold' },
    { line: 'Operating expenses', amountPaise: -expenses, note: 'Rent, electricity, salaries, etc.' },
    { line: 'Damaged / wasted stock', amountPaise: -otherCostsPaise, note: 'Stock written off at cost' },
    { line: 'Net profit', amountPaise: netPaise, note: 'Gross profit - expenses - write-offs' },
  ];
  return {
    title: `Profit report · ${range.label}`,
    summary: {
      salesPaise: orders.salesPaise, revenuePaise: items.revenuePaise, cogsPaise: items.cogsPaise, grossProfitPaise: grossPaise,
      grossMarginPct: items.revenuePaise ? Math.round((grossPaise / items.revenuePaise) * 1000) / 10 : 0,
      expensesPaise: expenses, otherCostsPaise, netProfitPaise: netPaise,
    },
    columns: [text('line', 'Line'), money('amountPaise', 'Amount'), text('note', 'Meaning')],
    rows,
    chart: null,
  };
}

async function customersReport(shop, range) {
  const rows = await Order.aggregate([
    { $match: { ...orderMatch(shop, range.from, range.to), customer: { $ne: null } } },
    { $group: { _id: '$customer', orders: { $sum: 1 }, purchasePaise: { $sum: netOrder }, duePaise: { $sum: '$balanceDuePaise' }, lastOrder: { $max: '$orderedAt' } } },
    { $sort: { purchasePaise: -1 } }, { $limit: 200 },
  ]);
  const customers = new Map((await Customer.find({ _id: { $in: rows.map((r) => r._id) } }).select('name phone balancePaise')).map((c) => [String(c._id), c]));
  const [all] = await Customer.aggregate([{ $match: { shop, active: true } }, { $group: { _id: null, customers: { $sum: 1 }, outstandingPaise: { $sum: '$balancePaise' }, withDue: { $sum: { $cond: [{ $gt: ['$balancePaise', 0] }, 1, 0] } } } }]);
  return {
    title: `Customer report · ${range.label}`,
    summary: { customers: all?.customers || 0, customersWithDue: all?.withDue || 0, outstandingPaise: all?.outstandingPaise || 0, activeCustomers: rows.length },
    columns: [text('name', 'Customer'), text('phone', 'Phone'), num('orders', 'Orders'), money('purchasePaise', 'Purchases'), money('balancePaise', 'Outstanding'), dateCol('lastOrder', 'Last order')],
    rows: rows.map((r) => ({ name: customers.get(String(r._id))?.name || 'Customer', phone: customers.get(String(r._id))?.phone || '', orders: r.orders, purchasePaise: r.purchasePaise, balancePaise: customers.get(String(r._id))?.balancePaise || 0, lastOrder: r.lastOrder })),
    chart: null,
  };
}

async function purchaseVsSales(shop, range) {
  const groupBy = range.to - range.from > 100 * 86400000 ? 'month' : 'day';
  const [sales, buys] = await Promise.all([
    salesSeries(shop, range, groupBy),
    series(Purchase, { shop, status: 'received', date: { $gte: range.from, $lt: range.to } }, 'date', '$totalPaise', { ...range, groupBy }),
  ]);
  const rows = sales.map((s, i) => ({ key: s.key, salesPaise: s.salesPaise, purchasesPaise: buys[i]?.valuePaise || 0 }));
  return {
    title: `Purchases vs sales · ${range.label}`,
    summary: { salesPaise: rows.reduce((n, r) => n + r.salesPaise, 0), purchasesPaise: rows.reduce((n, r) => n + r.purchasesPaise, 0) },
    columns: [text('key', groupBy === 'month' ? 'Month' : 'Date'), money('salesPaise', 'Sales'), money('purchasesPaise', 'Purchases')],
    rows,
    chart: { type: 'bar', x: 'key', series: [{ key: 'salesPaise', label: 'Sales', money: true }, { key: 'purchasesPaise', label: 'Purchases', money: true }] },
  };
}

async function udhaarReport(shop) {
  const customers = await Customer.find({ shop, active: true, balancePaise: { $gt: 0 } }).sort({ balancePaise: -1 }).limit(1000);
  const oldest = await Order.aggregate([
    { $match: { shop, status: { $in: SALE_STATUSES }, balanceDuePaise: { $gt: 0 }, customer: { $in: customers.map((c) => c._id) } } },
    { $group: { _id: '$customer', since: { $min: '$orderedAt' } } },
  ]);
  const since = new Map(oldest.map((o) => [String(o._id), o.since]));
  const now = Date.now();
  const rows = customers.map((c) => ({ name: c.name, phone: c.phone || '', balancePaise: c.balancePaise, since: since.get(String(c._id)), daysDue: since.get(String(c._id)) ? Math.floor((now - since.get(String(c._id)).getTime()) / 86400000) : null }));
  return {
    title: 'Due payments (udhaar) report',
    summary: { customers: rows.length, outstandingPaise: rows.reduce((n, r) => n + r.balancePaise, 0) },
    columns: [text('name', 'Customer'), text('phone', 'Phone'), money('balancePaise', 'Outstanding'), dateCol('since', 'Oldest due'), num('daysDue', 'Days')],
    rows,
    chart: null,
  };
}

/** Business analytics bundle: best seller, slow movers, growth, AOV, category performance, purchase vs sales. */
async function analyticsReport(shop, range) {
  const [sales, top, categories, pvs, profit] = await Promise.all([
    salesReport(shop, range), productsReport(shop, range), categoriesReport(shop, range), purchaseVsSales(shop, range), profitReport(shop, range),
  ]);
  const slowSince = addDays(new Date(), -30);
  const soldRecently = new Set((await OrderItem.distinct('product', { shop, countsAsSale: true, orderedAt: { $gte: slowSince } })).map(String));
  const stocked = await Product.find({ shop, isDeleted: false, status: 'active', stockMilli: { $gt: 0 } }).select('name unit stockMilli categoryName').limit(2000);
  const slow = stocked.filter((p) => !soldRecently.has(String(p._id))).slice(0, 20).map((p) => ({ name: p.name, category: p.categoryName, stock: qty(p.stockMilli), unit: unitLabel(p.unit) }));
  return {
    title: `Business analytics · ${range.label}`,
    summary: { ...sales.summary, grossProfitPaise: profit.summary.grossProfitPaise, netProfitPaise: profit.summary.netProfitPaise, purchasesPaise: pvs.summary.purchasesPaise },
    bestSelling: top.rows[0] || null,
    topProducts: top.rows.slice(0, 5),
    slowMoving: slow,
    categories: categories.rows,
    revenueTrend: sales.rows,
    purchaseVsSales: pvs.rows,
    columns: [],
    rows: [],
    chart: null,
  };
}

export const REPORTS = {
  sales: salesReport,
  products: (shop, range, q) => productsReport(shop, range, { view: q?.view }),
  categories: categoriesReport,
  purchases: purchasesReport,
  expenses: expensesReport,
  inventory: inventoryReport,
  profit: profitReport,
  customers: customersReport,
  'purchase-vs-sales': purchaseVsSales,
  udhaar: (shop) => udhaarReport(shop),
  analytics: analyticsReport,
};

export async function buildReport(shop, type, query, timezone) {
  const builder = REPORTS[type];
  if (!builder) return null;
  const range = resolveRange(query, timezone);
  const report = await builder(shop, range, query);
  return { type, range: { from: range.from, to: range.to, label: range.label }, ...report };
}

// ---- dashboard -------------------------------------------------------------------------------------------------------
export async function buildDashboard(shop, timezone) {
  const now = new Date();
  const today = resolveRange({ range: 'today' }, timezone, now);
  const yesterday = resolveRange({ range: 'yesterday' }, timezone, now);
  const week = resolveRange({ range: 'last7' }, timezone, now);
  const month = resolveRange({ range: 'this_month' }, timezone, now);
  const lastMonth = resolveRange({ range: 'last_month' }, timezone, now);
  const last30 = resolveRange({ range: 'last30' }, timezone, now);
  const p = zonedParts(now, timezone);
  const yearRange = { from: zonedMidnight(p.year, p.month - 11, 1, timezone), to: addDays(now, 1, timezone), timeZone: timezone };
  const tz = timezone;
  const ever = new Date(0);
  const soon = addDays(now, 1, tz);

  const [
    todayO, yesterdayO, weekO, prevWeekO, monthO, lastMonthO, allO, monthItems, todayExpenses,
    hourly, daily7, daily30, monthly, productStats, lowStock, owed, recentOrders, topProducts, categorySales,
  ] = await Promise.all([
    orderTotals(shop, today.from, today.to), orderTotals(shop, yesterday.from, yesterday.to),
    orderTotals(shop, week.from, week.to), orderTotals(shop, week.prevFrom, week.prevTo),
    orderTotals(shop, month.from, month.to), orderTotals(shop, lastMonth.from, lastMonth.to), orderTotals(shop, ever, soon),
    itemTotals(shop, month.from, month.to), sumExpenses(shop, today.from, today.to),
    salesSeries(shop, { ...today, timeZone: tz, tz }, 'hour'), salesSeries(shop, { ...week, tz }, 'day'), salesSeries(shop, { ...last30, tz }, 'day'),
    salesSeries(shop, { ...yearRange, tz }, 'month'),
    Product.aggregate([
      { $match: { shop, isDeleted: false, status: 'active' } },
      { $group: { _id: null, products: { $sum: 1 }, stockMilli: { $sum: '$stockMilli' }, low: { $sum: { $cond: [{ $and: [{ $gt: ['$stockMilli', 0] }, { $lte: ['$stockMilli', '$minStockMilli'] }] }, 1, 0] } }, out: { $sum: { $cond: [{ $lte: ['$stockMilli', 0] }, 1, 0] } }, value: { $sum: { $round: [{ $divide: [{ $multiply: ['$purchasePricePaise', '$stockMilli'] }, 1000] }, 0] } } } },
    ]),
    Product.find({ shop, isDeleted: false, status: 'active', $expr: { $lte: ['$stockMilli', '$minStockMilli'] } }).sort({ stockMilli: 1 }).limit(8),
    Customer.aggregate([{ $match: { shop, active: true } }, { $group: { _id: null, owed: { $sum: '$balancePaise' }, customers: { $sum: { $cond: [{ $gt: ['$balancePaise', 0] }, 1, 0] } } } }]),
    Order.find({ shop }).sort({ orderedAt: -1 }).limit(8).select('orderNumber customerName status totalPaise returnedPaise paymentStatus orderedAt itemCount source'),
    productSales(shop, last30).then((rows) => rows.sort((a, b) => b.quantity - a.quantity).slice(0, 5)),
    categoriesReport(shop, last30).then((r) => r.rows),
  ]);

  const ps = productStats[0] || {};
  return {
    stats: {
      todaySalesPaise: todayO.salesPaise, todayOrders: todayO.orders, totalRevenuePaise: allO.salesPaise,
      totalProducts: ps.products || 0, totalInventoryQuantity: qty(ps.stockMilli), inventoryValuePaise: ps.value || 0,
      lowStock: ps.low || 0, outOfStock: ps.out || 0,
      grossProfitMonthPaise: monthItems.revenuePaise - monthItems.cogsPaise,
      pendingPaymentsPaise: owed[0]?.owed || 0, customersWithDue: owed[0]?.customers || 0, todayExpensesPaise: todayExpenses,
    },
    charts: { daily: hourly, weekly: daily7, monthly: daily30, yearly: monthly },
    comparison: [
      { label: 'Today vs yesterday', currentPaise: todayO.salesPaise, previousPaise: yesterdayO.salesPaise, changePct: growth(todayO.salesPaise, yesterdayO.salesPaise) },
      { label: 'Last 7 days vs previous 7', currentPaise: weekO.salesPaise, previousPaise: prevWeekO.salesPaise, changePct: growth(weekO.salesPaise, prevWeekO.salesPaise) },
      { label: 'This month vs last month', currentPaise: monthO.salesPaise, previousPaise: lastMonthO.salesPaise, changePct: growth(monthO.salesPaise, lastMonthO.salesPaise) },
    ],
    recentOrders: recentOrders.map((o) => o.toJSON()),
    topProducts,
    lowStockProducts: lowStock.map((l) => l.toJSON()),
    categorySales,
  };
}
