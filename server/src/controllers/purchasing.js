import { Expense, Purchase, Supplier } from '../models/index.js';
import { asyncHandler, conflict, created, escapeRegex, notFound, ok, pageMeta, parsePagination, parseSort } from '../utils/http.js';
import { addDays, parseLocalDate } from '../utils/tz.js';
import { actorOf, audit } from '../services/basics.js';
import { addPurchasePayment, cancelPurchase, createPurchase, getPurchaseDetail } from '../services/purchaseService.js';

const searchFilter = (search, fields) => {
  const rx = new RegExp(escapeRegex(search), 'i');
  return { $or: fields.map((f) => ({ [f]: rx })) };
};

// ---- suppliers -----------------------------------------------------------------------------------------------------
export const listSuppliers = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query);
  const filter = { shop: req.user.shop, active: true, ...(req.query.search ? searchFilter(req.query.search, ['name', 'phone']) : {}) };
  const sort = parseSort(req.query.sort, ['name', 'balancePaise', 'createdAt'], { name: 1, _id: 1 });
  const [rows, total] = await Promise.all([Supplier.find(filter).sort(sort).skip(page.skip).limit(page.limit), Supplier.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const getSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOne({ _id: req.params.id, shop: req.user.shop, active: true });
  if (!supplier) throw notFound('Supplier');
  const purchases = await Purchase.find({ shop: req.user.shop, supplier: supplier._id }).sort({ date: -1 }).limit(20);
  ok(res, { ...supplier.toJSON(), purchases });
});

export const createSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.create({ shop: req.user.shop, ...req.body });
  audit(actorOf(req), 'supplier.create', 'supplier', supplier._id, supplier.name);
  created(res, supplier);
});

export const updateSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOneAndUpdate({ _id: req.params.id, shop: req.user.shop, active: true }, { $set: req.body }, { new: true, runValidators: true });
  if (!supplier) throw notFound('Supplier');
  audit(actorOf(req), 'supplier.update', 'supplier', supplier._id, supplier.name);
  ok(res, supplier);
});

export const deleteSupplier = asyncHandler(async (req, res) => {
  const supplier = await Supplier.findOne({ _id: req.params.id, shop: req.user.shop, active: true });
  if (!supplier) throw notFound('Supplier');
  if (supplier.balancePaise > 0) throw conflict('You still owe this supplier money. Record the payment first.');
  supplier.active = false;
  await supplier.save();
  audit(actorOf(req), 'supplier.delete', 'supplier', supplier._id, supplier.name);
  ok(res, { deleted: true });
});

// ---- purchases -----------------------------------------------------------------------------------------------------
export const listPurchases = asyncHandler(async (req, res) => {
  const q = req.query;
  const page = parsePagination(q);
  const filter = { shop: req.user.shop };
  if (q.supplier) filter.supplier = q.supplier;
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.search) Object.assign(filter, searchFilter(q.search, ['purchaseNumber', 'supplierName', 'supplierInvoice']));
  const from = parseLocalDate(q.from, req.timezone);
  const to = parseLocalDate(q.to, req.timezone);
  if (from || to) filter.date = { ...(from && { $gte: from }), ...(to && { $lt: addDays(to, 1, req.timezone) }) };
  const [rows, total] = await Promise.all([Purchase.find(filter).sort({ date: -1, _id: -1 }).skip(page.skip).limit(page.limit), Purchase.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const getPurchase = asyncHandler(async (req, res) => ok(res, await getPurchaseDetail(req.user.shop, req.params.id)));
export const createPurchaseHandler = asyncHandler(async (req, res) => created(res, await createPurchase(actorOf(req), req.body)));
export const payPurchase = asyncHandler(async (req, res) => ok(res, await addPurchasePayment(actorOf(req), req.params.id, req.body)));
export const cancelPurchaseHandler = asyncHandler(async (req, res) => ok(res, await cancelPurchase(actorOf(req), req.params.id, req.body?.reason)));

// ---- expenses ------------------------------------------------------------------------------------------------------
export const listExpenses = asyncHandler(async (req, res) => {
  const q = req.query;
  const page = parsePagination(q);
  const filter = { shop: req.user.shop };
  if (q.category) filter.category = q.category;
  if (q.search) Object.assign(filter, searchFilter(q.search, ['title', 'notes']));
  const from = parseLocalDate(q.from, req.timezone);
  const to = parseLocalDate(q.to, req.timezone);
  if (from || to) filter.date = { ...(from && { $gte: from }), ...(to && { $lt: addDays(to, 1, req.timezone) }) };
  const [rows, total, sums] = await Promise.all([
    Expense.find(filter).sort({ date: -1, _id: -1 }).skip(page.skip).limit(page.limit),
    Expense.countDocuments(filter),
    Expense.aggregate([{ $match: filter }, { $group: { _id: '$category', totalPaise: { $sum: '$amountPaise' } } }, { $sort: { totalPaise: -1 } }]),
  ]);
  ok(res, { items: rows, totalPaise: sums.reduce((n, s) => n + s.totalPaise, 0), byCategory: sums.map((s) => ({ category: s._id, totalPaise: s.totalPaise })) }, pageMeta(page, total));
});

export const createExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.create({ shop: req.user.shop, createdBy: req.user._id, ...req.body, date: req.body.date ? new Date(req.body.date) : new Date() });
  audit(actorOf(req), 'expense.create', 'expense', expense._id, `${expense.title} ₹${expense.amountPaise / 100}`);
  created(res, expense);
});

export const updateExpense = asyncHandler(async (req, res) => {
  const data = { ...req.body, ...(req.body.date ? { date: new Date(req.body.date) } : {}) };
  const expense = await Expense.findOneAndUpdate({ _id: req.params.id, shop: req.user.shop }, { $set: data }, { new: true, runValidators: true });
  if (!expense) throw notFound('Expense');
  audit(actorOf(req), 'expense.update', 'expense', expense._id, expense.title);
  ok(res, expense);
});

export const deleteExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.findOneAndDelete({ _id: req.params.id, shop: req.user.shop });
  if (!expense) throw notFound('Expense');
  audit(actorOf(req), 'expense.delete', 'expense', expense._id, `${expense.title} ₹${expense.amountPaise / 100}`);
  ok(res, { deleted: true });
});
