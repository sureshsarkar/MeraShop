import { Customer, CustomerTransaction, Order, OrderItem, Payment, ReturnRecord } from '../models/index.js';
import { SALE_STATUSES } from '../constants/index.js';
import { asyncHandler, conflict, created, escapeRegex, notFound, ok, pageMeta, parsePagination, parseSort } from '../utils/http.js';
import { addDays, parseLocalDate } from '../utils/tz.js';
import { withTransaction } from '../utils/transaction.js';
import { actorOf, audit } from '../services/basics.js';
import { addLedgerEntry, collectPayment } from '../services/customerLedgerService.js';
import { cancelOrder, completePendingOrder, createOrder, getOrderDetail, updateOrderDetails, updatePendingOrder } from '../services/orderService.js';
import { createReturn } from '../services/returnService.js';

// ---- orders --------------------------------------------------------------------------------------------------------
export const listOrders = asyncHandler(async (req, res) => {
  const q = req.query;
  const page = parsePagination(q);
  const filter = { shop: req.user.shop };
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.source) filter.source = q.source;
  if (q.customer) filter.customer = q.customer;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ orderNumber: rx }, { invoiceNumber: rx }, { customerName: rx }, { customerPhone: rx }];
  }
  const from = parseLocalDate(q.from, req.timezone);
  const to = parseLocalDate(q.to, req.timezone);
  if (from || to) filter.orderedAt = { ...(from && { $gte: from }), ...(to && { $lt: addDays(to, 1, req.timezone) }) };
  if (q.product) filter._id = { $in: await OrderItem.distinct('order', { shop: req.user.shop, product: q.product }) };

  const sort = parseSort(q.sort, ['orderedAt', 'totalPaise', 'orderNumber'], { orderedAt: -1, _id: -1 });
  const [rows, total] = await Promise.all([Order.find(filter).sort(sort).skip(page.skip).limit(page.limit), Order.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const getOrder = asyncHandler(async (req, res) => ok(res, await getOrderDetail(req.user.shop, req.params.id)));

export const createOrderHandler = asyncHandler(async (req, res) => {
  const { order, duplicate } = await createOrder(actorOf(req), req.body);
  res.status(duplicate ? 200 : 201).json({ success: true, data: order, duplicate });
});

export const updateOrderHandler = asyncHandler(async (req, res) => ok(res, await updatePendingOrder(actorOf(req), req.params.id, req.body)));
export const updateOrderDetailsHandler = asyncHandler(async (req, res) => ok(res, await updateOrderDetails(actorOf(req), req.params.id, req.body)));
export const completeOrderHandler = asyncHandler(async (req, res) => ok(res, await completePendingOrder(actorOf(req), req.params.id, req.body)));
export const cancelOrderHandler = asyncHandler(async (req, res) => ok(res, await cancelOrder(actorOf(req), req.params.id, req.body.reason)));
export const returnOrderHandler = asyncHandler(async (req, res) => created(res, await createReturn(actorOf(req), req.params.id, req.body)));

export const listReturns = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query);
  const filter = { shop: req.user.shop };
  const [rows, total] = await Promise.all([ReturnRecord.find(filter).sort({ createdAt: -1 }).skip(page.skip).limit(page.limit), ReturnRecord.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

// ---- customers -----------------------------------------------------------------------------------------------------
export const listCustomers = asyncHandler(async (req, res) => {
  const q = req.query;
  const page = parsePagination(q);
  const filter = { shop: req.user.shop, active: true };
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ name: rx }, { phone: rx }];
  }
  if (q.due) filter.balancePaise = { $gt: 0 };
  const sort = parseSort(q.sort, ['name', 'balancePaise', 'totalPurchasePaise', 'lastOrderAt', 'totalOrders'], { name: 1, _id: 1 });
  const [rows, total] = await Promise.all([Customer.find(filter).sort(sort).skip(page.skip).limit(page.limit), Customer.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const getCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, shop: req.user.shop, active: true });
  if (!customer) throw notFound('Customer');
  const [orders, dueOrders] = await Promise.all([
    Order.find({ shop: req.user.shop, customer: customer._id }).sort({ orderedAt: -1 }).limit(10),
    Order.find({ shop: req.user.shop, customer: customer._id, balanceDuePaise: { $gt: 0 }, status: { $in: SALE_STATUSES } }).sort({ orderedAt: 1 }).limit(20),
  ]);
  ok(res, { ...customer.toJSON(), recentOrders: orders, dueOrders });
});

export const createCustomer = asyncHandler(async (req, res) => {
  const { openingBalancePaise = 0, ...data } = req.body;
  const customer = await withTransaction(async (session) => {
    const [doc] = await Customer.create([{ shop: req.user.shop, ...data }], { session });
    if (openingBalancePaise > 0) {
      return addLedgerEntry({ shop: req.user.shop, customerId: doc._id, type: 'opening_balance', amountPaise: openingBalancePaise, note: 'Previous balance', user: req.user._id, session });
    }
    return doc;
  });
  audit(actorOf(req), 'customer.create', 'customer', customer._id, customer.name);
  created(res, customer);
});

export const updateCustomer = asyncHandler(async (req, res) => {
  const { openingBalancePaise, ...data } = req.body; // opening balance only applies at creation; later changes go through the ledger
  const customer = await Customer.findOneAndUpdate({ _id: req.params.id, shop: req.user.shop, active: true }, { $set: data }, { new: true, runValidators: true });
  if (!customer) throw notFound('Customer');
  audit(actorOf(req), 'customer.update', 'customer', customer._id, customer.name);
  ok(res, customer);
});

export const deleteCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, shop: req.user.shop, active: true });
  if (!customer) throw notFound('Customer');
  if (customer.balancePaise !== 0) throw conflict('This customer still has an outstanding balance. Settle it first.');
  customer.active = false;
  await customer.save();
  audit(actorOf(req), 'customer.delete', 'customer', customer._id, customer.name);
  ok(res, { deleted: true });
});

export const customerLedger = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query, { defaultLimit: 30 });
  const filter = { shop: req.user.shop, customer: req.params.id };
  const [rows, total] = await Promise.all([CustomerTransaction.find(filter).sort({ date: -1, _id: -1 }).skip(page.skip).limit(page.limit), CustomerTransaction.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const customerOrders = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query);
  const filter = { shop: req.user.shop, customer: req.params.id };
  const [rows, total] = await Promise.all([Order.find(filter).sort({ orderedAt: -1 }).skip(page.skip).limit(page.limit), Order.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const customerPayments = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query);
  const filter = { shop: req.user.shop, customer: req.params.id, kind: { $in: ['collection', 'sale', 'refund'] } };
  const [rows, total] = await Promise.all([Payment.find(filter).sort({ paidAt: -1 }).skip(page.skip).limit(page.limit), Payment.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const collectCustomerPayment = asyncHandler(async (req, res) => {
  const { customer, payment } = await collectPayment(actorOf(req), req.params.id, req.body);
  audit(actorOf(req), 'customer.payment', 'customer', customer._id, `${customer.name} paid ₹${req.body.amountPaise / 100}`);
  created(res, { customer, payment });
});

// ---- udhaar (credit) overview --------------------------------------------------------------------------------------
export const udhaarOverview = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query);
  const filter = { shop: req.user.shop, active: true, balancePaise: { $gt: 0 } };
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: rx }, { phone: rx }];
  }
  const [rows, total, totals] = await Promise.all([
    Customer.find(filter).sort({ balancePaise: -1 }).skip(page.skip).limit(page.limit),
    Customer.countDocuments(filter),
    Customer.aggregate([{ $match: { shop: req.user.shop, active: true, balancePaise: { $gt: 0 } } }, { $group: { _id: null, outstandingPaise: { $sum: '$balancePaise' }, customers: { $sum: 1 } } }]),
  ]);
  const oldest = await Order.aggregate([
    { $match: { shop: req.user.shop, status: { $in: SALE_STATUSES }, balanceDuePaise: { $gt: 0 }, customer: { $in: rows.map((r) => r._id) } } },
    { $group: { _id: '$customer', since: { $min: '$orderedAt' } } },
  ]);
  const since = new Map(oldest.map((o) => [String(o._id), o.since]));
  const collected = await Payment.aggregate([
    { $match: { shop: req.user.shop, kind: 'collection', paidAt: { $gte: addDays(new Date(), -30, req.timezone) } } },
    { $group: { _id: null, total: { $sum: '$amountPaise' } } },
  ]);
  ok(res, {
    summary: { outstandingPaise: totals[0]?.outstandingPaise || 0, customers: totals[0]?.customers || 0, collectedLast30DaysPaise: collected[0]?.total || 0 },
    customers: rows.map((c) => ({ ...c.toJSON(), dueSince: since.get(String(c._id)) || null })),
  }, pageMeta(page, total));
});

export const collectionHistory = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query);
  const filter = { shop: req.user.shop, kind: 'collection' };
  const [rows, total] = await Promise.all([
    Payment.find(filter).sort({ paidAt: -1 }).skip(page.skip).limit(page.limit).populate('customer', 'name phone'),
    Payment.countDocuments(filter),
  ]);
  ok(res, rows, pageMeta(page, total));
});
