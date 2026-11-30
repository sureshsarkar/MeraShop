import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Customer, Expense, InventoryTransaction, Order, Product, Purchase, Shop, Supplier, User } from './models.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL ?? 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 }));

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (status, message) => Object.assign(new Error(message), { status });
const paise = (value) => Math.round(Number(value || 0) * 100);
const rupees = (value) => Number(value || 0) / 100;
const shopQuery = (req, extra = {}) => ({ shop: req.user.shop, ...extra });
const auth = asyncRoute(async (req, _res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) throw fail(401, 'Please sign in to continue.');
  try { const payload = jwt.verify(token, process.env.JWT_SECRET); req.user = await User.findById(payload.sub).select('name email role shop'); }
  catch { throw fail(401, 'Session expired. Please sign in again.'); }
  if (!req.user) throw fail(401, 'Account not found.');
  next();
});
const list = (Model, req, sort = { createdAt: -1 }) => Model.find(shopQuery(req)).sort(sort).limit(Math.min(Number(req.query.limit) || 200, 500));
const makeToken = (user) => jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const validate = (schema, data) => { const result = schema.safeParse(data); if (!result.success) throw fail(400, result.error.issues.map((i) => i.message).join(', ')); return result.data; };
const textSchema = z.string().trim().min(1).max(120);

app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: mongoose.connection.readyState === 1 ? 'ok' : 'database_disconnected', database: mongoose.connection.readyState === 1 } }));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const input = validate(z.object({ name: textSchema, email: z.string().email(), password: z.string().min(8), shopName: textSchema }), req.body);
  if (await User.exists({ email: input.email.toLowerCase() })) throw fail(409, 'An account with this email already exists.');
  const shop = await Shop.create({ name: input.shopName });
  const user = await User.create({ name: input.name, email: input.email, passwordHash: await bcrypt.hash(input.password, 12), shop: shop.id });
  res.status(201).json({ success: true, data: { token: makeToken(user), user: { id: user.id, name: user.name, email: user.email, role: user.role }, shop } });
}));
app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const input = validate(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
  const user = await User.findOne({ email: input.email.toLowerCase() }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) throw fail(401, 'Email or password is incorrect.');
  res.json({ success: true, data: { token: makeToken(user), user: { id: user.id, name: user.name, email: user.email, role: user.role } } });
}));
app.use('/api', auth);
app.get('/api/auth/me', asyncRoute(async (req, res) => res.json({ success: true, data: { user: req.user, shop: await Shop.findById(req.user.shop) } })));

app.get('/api/products', asyncRoute(async (req, res) => {
  const q = { shop: req.user.shop, active: { $ne: false } };
  if (req.query.search) q.$or = ['name', 'sku', 'barcode', 'category'].map((key) => ({ [key]: { $regex: req.query.search, $options: 'i' } }));
  if (req.query.category) q.category = req.query.category;
  if (req.query.stock === 'low') q.$expr = { $lte: ['$stock', '$minStock'] };
  if (req.query.stock === 'out') q.stock = 0;
  res.json({ success: true, data: await Product.find(q).sort({ name: 1 }).limit(500) });
}));
app.post('/api/products', asyncRoute(async (req, res) => {
  const data = validate(z.object({ name: textSchema, sku: z.string().optional().transform((value) => value?.trim() || undefined), barcode: z.string().optional(), category: z.string().optional(), description: z.string().optional(), purchasePrice: z.coerce.number().min(0).default(0), sellingPrice: z.coerce.number().min(0), stock: z.coerce.number().min(0).default(0), minStock: z.coerce.number().min(0).default(5), unit: z.string().default('Piece'), supplier: z.string().optional() }), req.body);
  const session = await mongoose.startSession(); let product;
  try { await session.withTransaction(async () => {
    [product] = await Product.create([{ ...data, shop: req.user.shop, purchasePricePaise: paise(data.purchasePrice), sellingPricePaise: paise(data.sellingPrice) }], { session });
    if (data.stock) await InventoryTransaction.create([{ shop: req.user.shop, product: product.id, productName: product.name, type: 'opening', quantity: data.stock, balanceAfter: data.stock, user: req.user.id, note: 'Opening stock' }], { session });
  }); } finally { await session.endSession(); }
  res.status(201).json({ success: true, data: product });
}));
app.patch('/api/products/:id', asyncRoute(async (req, res) => {
  const allowed = ['name', 'sku', 'barcode', 'category', 'subcategory', 'description', 'imageUrl', 'purchasePrice', 'sellingPrice', 'minStock', 'unit', 'supplier', 'active'];
  const data = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  if (data.sku === '') data.sku = undefined;
  if (data.sellingPrice !== undefined) { data.sellingPricePaise = paise(data.sellingPrice); delete data.sellingPrice; }
  if (data.purchasePrice !== undefined) { data.purchasePricePaise = paise(data.purchasePrice); delete data.purchasePrice; }
  delete data.stock;
  const p = await Product.findOneAndUpdate(shopQuery(req, { _id: req.params.id }), data, { new: true, runValidators: true });
  if (!p) throw fail(404, 'Product not found.'); res.json({ success: true, data: p });
}));
app.delete('/api/products/:id', asyncRoute(async (req, res) => { const p = await Product.findOneAndUpdate(shopQuery(req, { _id: req.params.id }), { active: false }, { new: true }); if (!p) throw fail(404, 'Product not found.'); res.json({ success: true, data: p }); }));

app.get('/api/customers', asyncRoute(async (req, res) => res.json({ success: true, data: await list(Customer, req, { name: 1 }) })));
app.post('/api/customers', asyncRoute(async (req, res) => res.status(201).json({ success: true, data: await Customer.create({ ...req.body, shop: req.user.shop }) })));
app.patch('/api/customers/:id', asyncRoute(async (req, res) => { const data = Object.fromEntries(Object.entries(req.body).filter(([key]) => ['name', 'phone', 'address', 'notes'].includes(key))); const c = await Customer.findOneAndUpdate(shopQuery(req, { _id: req.params.id }), data, { new: true, runValidators: true }); if (!c) throw fail(404, 'Customer not found.'); res.json({ success: true, data: c }); }));
app.post('/api/customers/:id/payments', asyncRoute(async (req, res) => {
  const amountPaise = paise(z.coerce.number().positive().parse(req.body.amount));
  const customer = await Customer.findOneAndUpdate(shopQuery(req, { _id: req.params.id, balancePaise: { $gte: amountPaise } }), { $inc: { balancePaise: -amountPaise }, $push: { payments: { amountPaise, method: req.body.method || 'Cash', note: req.body.note || '' } } }, { new: true, runValidators: true });
  if (!customer) throw fail(409, 'Customer not found or payment exceeds the outstanding balance.');
  res.status(201).json({ success: true, data: customer });
}));
app.get('/api/suppliers', asyncRoute(async (req, res) => res.json({ success: true, data: await list(Supplier, req, { name: 1 }) })));
app.post('/api/suppliers', asyncRoute(async (req, res) => res.status(201).json({ success: true, data: await Supplier.create({ ...req.body, shop: req.user.shop }) })));
app.patch('/api/suppliers/:id', asyncRoute(async (req, res) => { const data = Object.fromEntries(Object.entries(req.body).filter(([key]) => ['name', 'phone', 'address', 'notes'].includes(key))); const s = await Supplier.findOneAndUpdate(shopQuery(req, { _id: req.params.id }), data, { new: true, runValidators: true }); if (!s) throw fail(404, 'Supplier not found.'); res.json({ success: true, data: s }); }));

app.get('/api/orders', asyncRoute(async (req, res) => res.json({ success: true, data: await list(Order, req, { createdAt: -1 }) })));
app.post('/api/orders', asyncRoute(async (req, res) => {
  const requested = validate(z.array(z.object({ productId: z.string(), quantity: z.coerce.number().positive(), unitPrice: z.coerce.number().nonnegative().optional() })).min(1), req.body.items);
  const items = [...requested.reduce((map, line) => { const current = map.get(line.productId); map.set(line.productId, current ? { ...current, quantity: current.quantity + line.quantity } : line); return map; }, new Map()).values()];
  const session = await mongoose.startSession(); let saved;
  const orderNumber = `${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  try { await session.withTransaction(async () => {
    if (req.body.customerId && !(await Customer.exists({ _id: req.body.customerId, shop: req.user.shop }).session(session))) throw fail(404, 'Customer not found.');
    const products = await Product.find({ _id: { $in: items.map((i) => i.productId) }, shop: req.user.shop, active: true }).session(session);
    const lines = [];
    for (const item of items) {
      const product = products.find((p) => p.id === item.productId); if (!product) throw fail(404, 'A product in this order was not found.');
      const update = await Product.updateOne({ _id: product.id, shop: req.user.shop, stock: { $gte: item.quantity } }, { $inc: { stock: -item.quantity } }, { session });
      if (!update.modifiedCount) throw fail(409, `Not enough stock for ${product.name}.`);
      const unitPricePaise = item.unitPrice === undefined ? product.sellingPricePaise : paise(item.unitPrice);
      lines.push({ product: product.id, name: product.name, quantity: item.quantity, unit: product.unit, unitPricePaise, costPaise: product.purchasePricePaise, amountPaise: Math.round(unitPricePaise * item.quantity) });
      await InventoryTransaction.create([{ shop: req.user.shop, product: product.id, productName: product.name, type: 'sale', quantity: -item.quantity, balanceAfter: product.stock - item.quantity, reference: orderNumber, user: req.user.id }], { session });
    }
    const subtotalPaise = Math.round(lines.reduce((sum, line) => sum + line.amountPaise, 0)); const discountPaise = paise(validate(z.coerce.number().min(0).default(0), req.body.discount ?? 0)); const taxPaise = paise(validate(z.coerce.number().min(0).default(0), req.body.tax ?? 0)); if (discountPaise > subtotalPaise) throw fail(400, 'Discount cannot exceed the subtotal.'); const totalPaise = Math.max(0, subtotalPaise - discountPaise + taxPaise); const paidPaise = req.body.paid === undefined ? totalPaise : paise(validate(z.coerce.number().min(0), req.body.paid));
    [saved] = await Order.create([{ shop: req.user.shop, orderNumber, items: lines, subtotalPaise, discountPaise, taxPaise, totalPaise, paidPaise, paymentMethod: req.body.paymentMethod || 'Cash', paymentStatus: paidPaise >= totalPaise ? 'paid' : paidPaise ? 'partial' : 'due', customer: req.body.customerId || undefined, customerName: req.body.customerName, customerPhone: req.body.customerPhone, notes: req.body.notes }], { session });
    if (saved.customer && paidPaise < totalPaise) await Customer.updateOne({ _id: saved.customer, shop: req.user.shop }, { $inc: { balancePaise: totalPaise - paidPaise } }, { session });
  }); } finally { await session.endSession(); }
  res.status(201).json({ success: true, data: saved });
}));
app.post('/api/orders/:id/cancel', asyncRoute(async (req, res) => {
  const session = await mongoose.startSession(); let order;
  try { await session.withTransaction(async () => { order = await Order.findOne(shopQuery(req, { _id: req.params.id })).session(session); if (!order) throw fail(404, 'Order not found.'); if (order.status !== 'completed') throw fail(409, 'Only completed orders can be cancelled.');
    for (const item of order.items) { const product = await Product.findOneAndUpdate({ _id: item.product, shop: req.user.shop }, { $inc: { stock: item.quantity } }, { new: true, session }); if (product) await InventoryTransaction.create([{ shop: req.user.shop, product: product.id, productName: item.name, type: 'return', quantity: item.quantity, balanceAfter: product.stock, reference: order.orderNumber, user: req.user.id, note: 'Order cancellation' }], { session }); }
    if (order.customer && order.paidPaise < order.totalPaise) await Customer.updateOne({ _id: order.customer, shop: req.user.shop }, { $inc: { balancePaise: -(order.totalPaise - order.paidPaise) } }, { session }); order.status = 'cancelled'; await order.save({ session });
  }); } finally { await session.endSession(); }
  res.json({ success: true, data: order });
}));

app.get('/api/inventory', asyncRoute(async (req, res) => res.json({ success: true, data: await list(InventoryTransaction, req) })));
app.post('/api/inventory/adjust', asyncRoute(async (req, res) => {
  const quantity = Number(req.body.quantity); if (!Number.isFinite(quantity) || quantity === 0) throw fail(400, 'Enter a non-zero stock adjustment.');
  const session = await mongoose.startSession(); let transaction;
  try { await session.withTransaction(async () => { const p = await Product.findOneAndUpdate({ _id: req.body.productId, shop: req.user.shop, ...(quantity < 0 ? { stock: { $gte: Math.abs(quantity) } } : {}) }, { $inc: { stock: quantity } }, { new: true, session }); if (!p) throw fail(409, 'Product was not found or stock would become negative.'); [transaction] = await InventoryTransaction.create([{ shop: req.user.shop, product: p.id, productName: p.name, type: 'adjustment', quantity, balanceAfter: p.stock, note: req.body.note || 'Manual adjustment', user: req.user.id }], { session }); }); } finally { await session.endSession(); }
  res.status(201).json({ success: true, data: transaction });
}));

app.get('/api/purchases', asyncRoute(async (req, res) => res.json({ success: true, data: await list(Purchase, req) })));
app.post('/api/purchases', asyncRoute(async (req, res) => {
  const items = validate(z.array(z.object({ productId: z.string(), quantity: z.coerce.number().positive(), unitCost: z.coerce.number().nonnegative() })).min(1), req.body.items);
  const session = await mongoose.startSession(); let purchase;
  try { await session.withTransaction(async () => { const lines = []; if (req.body.supplierId && !(await Supplier.exists({ _id: req.body.supplierId, shop: req.user.shop }).session(session))) throw fail(404, 'Supplier not found.'); for (const item of items) { const p = await Product.findOneAndUpdate({ _id: item.productId, shop: req.user.shop }, { $inc: { stock: item.quantity }, $set: { purchasePricePaise: paise(item.unitCost) } }, { new: true, session }); if (!p) throw fail(404, 'Product not found.'); const amountPaise = Math.round(paise(item.unitCost) * item.quantity); lines.push({ product: p.id, name: p.name, quantity: item.quantity, unitCostPaise: paise(item.unitCost), amountPaise }); await InventoryTransaction.create([{ shop: req.user.shop, product: p.id, productName: p.name, type: 'purchase', quantity: item.quantity, balanceAfter: p.stock, note: 'Stock purchase', user: req.user.id }], { session }); }
    const totalPaise = Math.round(lines.reduce((sum, x) => sum + x.amountPaise, 0)); [purchase] = await Purchase.create([{ shop: req.user.shop, purchaseNumber: `PO-${Date.now()}`, supplier: req.body.supplierId || undefined, supplierName: req.body.supplierName, items: lines, totalPaise, paidPaise: paise(req.body.paid ?? rupees(totalPaise)), notes: req.body.notes }], { session });
  }); } finally { await session.endSession(); }
  res.status(201).json({ success: true, data: purchase });
}));

app.get('/api/expenses', asyncRoute(async (req, res) => res.json({ success: true, data: await list(Expense, req, { date: -1 }) })));
app.post('/api/expenses', asyncRoute(async (req, res) => { const input = validate(z.object({ title: textSchema, category: z.string().default('Other'), amount: z.coerce.number().positive(), date: z.coerce.date().optional(), notes: z.string().optional() }), req.body); res.status(201).json({ success: true, data: await Expense.create({ ...input, amountPaise: paise(input.amount), shop: req.user.shop }) }); }));
app.delete('/api/expenses/:id', asyncRoute(async (req, res) => { const e = await Expense.findOneAndDelete(shopQuery(req, { _id: req.params.id })); if (!e) throw fail(404, 'Expense not found.'); res.json({ success: true, data: e }); }));
app.get('/api/settings', asyncRoute(async (req, res) => res.json({ success: true, data: await Shop.findById(req.user.shop) })));
app.patch('/api/settings', asyncRoute(async (req, res) => { const data = Object.fromEntries(Object.entries(req.body).filter(([key]) => ['name', 'address', 'phone', 'gstin', 'currency', 'locale', 'invoicePrefix', 'invoiceNote'].includes(key))); const s = await Shop.findByIdAndUpdate(req.user.shop, data, { new: true, runValidators: true }); res.json({ success: true, data: s }); }));

app.get('/api/dashboard', asyncRoute(async (req, res) => {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const [todayOrders, allOrders, products, lowStock, customers, expenses, recentOrders, transactions] = await Promise.all([
    Order.find({ shop: req.user.shop, createdAt: { $gte: start }, status: 'completed' }), Order.find({ shop: req.user.shop, status: 'completed' }).select('totalPaise items createdAt'), Product.find({ shop: req.user.shop, active: true }).select('stock minStock name'), Product.find({ shop: req.user.shop, active: true, $expr: { $lte: ['$stock', '$minStock'] } }).sort({ stock: 1 }).limit(8), Customer.find({ shop: req.user.shop }).select('balancePaise'), Expense.find({ shop: req.user.shop, date: { $gte: start } }).select('amountPaise'), Order.find({ shop: req.user.shop }).sort({ createdAt: -1 }).limit(6), Order.find({ shop: req.user.shop, status: 'completed' }).sort({ createdAt: -1 }).limit(200).select('totalPaise createdAt'),
  ]);
  const chart = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); d.setHours(0, 0, 0, 0); const next = new Date(d); next.setDate(d.getDate() + 1); return { day: d.toLocaleDateString('en-IN', { weekday: 'short' }), sales: rupees(transactions.filter((o) => o.createdAt >= d && o.createdAt < next).reduce((n, o) => n + o.totalPaise, 0)) }; });
  res.json({ success: true, data: { todaySales: rupees(todayOrders.reduce((n, o) => n + o.totalPaise, 0)), todayOrders: todayOrders.length, revenue: rupees(allOrders.reduce((n, o) => n + o.totalPaise, 0)), products: products.length, stockUnits: products.reduce((n, p) => n + p.stock, 0), lowStock: lowStock.length, outOfStock: products.filter((p) => p.stock === 0).length, receivables: rupees(customers.reduce((n, c) => n + c.balancePaise, 0)), todayExpenses: rupees(expenses.reduce((n, e) => n + e.amountPaise, 0)), estimatedProfit: rupees(allOrders.reduce((n, o) => n + o.items.reduce((m, i) => m + (i.unitPricePaise - i.costPaise) * i.quantity, 0), 0)), chart, lowStockItems: lowStock, recentOrders } });
}));
app.get('/api/reports', asyncRoute(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(new Date().setDate(new Date().getDate() - 30)); const to = req.query.to ? new Date(req.query.to) : new Date(); to.setHours(23, 59, 59, 999);
  const [orders, expenses, products] = await Promise.all([Order.find({ shop: req.user.shop, createdAt: { $gte: from, $lte: to }, status: 'completed' }), Expense.find({ shop: req.user.shop, date: { $gte: from, $lte: to } }), Product.find({ shop: req.user.shop }).select('name stock purchasePricePaise')]);
  const topProducts = Object.values(orders.flatMap((o) => o.items).reduce((acc, i) => { acc[i.name] ??= { name: i.name, quantity: 0, revenue: 0 }; acc[i.name].quantity += i.quantity; acc[i.name].revenue += i.amountPaise; return acc; }, {})).sort((a, b) => b.quantity - a.quantity).slice(0, 10);
  res.json({ success: true, data: { sales: rupees(orders.reduce((n, o) => n + o.totalPaise, 0)), orders: orders.length, expenses: rupees(expenses.reduce((n, e) => n + e.amountPaise, 0)), grossProfit: rupees(orders.reduce((n, o) => n + o.items.reduce((m, i) => m + (i.unitPricePaise - i.costPaise) * i.quantity, 0), 0)), inventoryValue: rupees(products.reduce((n, p) => n + p.stock * p.purchasePricePaise, 0)), topProducts } });
}));

app.use((err, _req, res, _next) => { if (err instanceof mongoose.Error.ValidationError) return res.status(400).json({ success: false, message: err.message }); if (err.code === 11000) return res.status(409).json({ success: false, message: 'That value is already in use.' }); const status = err.status || 500; if (status >= 500) console.error(err); return res.status(status).json({ success: false, message: status >= 500 ? 'Internal server error' : err.message }); });

const port = Number(process.env.PORT) || 5000;
app.listen(port, async () => { try { await mongoose.connect(process.env.MONGODB_URI); await mongoose.connection.syncIndexes(); console.log(`MeraShop API listening on ${port}; MongoDB connected.`); } catch (error) { console.error(`MongoDB connection failed: ${error.message}`); } });
