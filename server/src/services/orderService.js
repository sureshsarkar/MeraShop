import { Customer, Order, OrderItem, Payment, Product, ReturnRecord, Shop } from '../models/index.js';
import { UNITS } from '../constants/index.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/http.js';
import { withTransaction } from '../utils/transaction.js';
import { toMilli, lineAmount, isWhole } from '../utils/qty.js';
import { computeTotals } from '../utils/pricing.js';
import { applyStockChange } from './inventoryService.js';
import { addLedgerEntry, refreshOrderMoney } from './customerLedgerService.js';
import { getSettings, nextNumber, audit } from './basics.js';
import { checkStockAlerts } from './notificationService.js';

const unitLabel = (code) => UNITS[code]?.label || code;

/** Turn requested lines into priced, validated order-item snapshots. */
async function buildLines(shop, rawItems, settings, session) {
  const ids = [...new Set(rawItems.map((i) => String(i.productId)))];
  const products = await Product.find({ _id: { $in: ids }, shop, isDeleted: false }).session(session ?? null);
  const byId = new Map(products.map((p) => [String(p._id), p]));

  return rawItems.map((item) => {
    const product = byId.get(String(item.productId));
    if (!product) throw notFound('A product in this order');
    if (product.status !== 'active') throw badRequest(`${product.name} is inactive and cannot be sold.`);
    const quantityMilli = toMilli(item.quantity);
    if (quantityMilli <= 0) throw badRequest(`Enter a quantity for ${product.name}.`);
    if (!UNITS[product.unit]?.decimal && !isWhole(quantityMilli)) {
      throw badRequest(`${product.name} is sold in whole ${unitLabel(product.unit)}s only.`);
    }

    const catalogueAmount = lineAmount(product.sellingPricePaise, quantityMilli);
    const amountPaise = item.amountPaise ?? (item.unitPricePaise !== undefined ? lineAmount(item.unitPricePaise, quantityMilli) : catalogueAmount);
    if (amountPaise !== catalogueAmount && !settings.orders.allowPriceOverride) {
      throw forbidden(`Changing the price of ${product.name} is switched off in Order Settings.`);
    }
    const unitPricePaise = item.unitPricePaise ?? (item.amountPaise !== undefined ? Math.round((amountPaise * 1000) / quantityMilli) : product.sellingPricePaise);

    return {
      product,
      doc: {
        shop, product: product._id, name: product.name, sku: product.sku, unit: product.unit, categoryName: product.categoryName,
        quantityMilli, unitPricePaise, costPaise: product.purchasePricePaise, amountPaise,
        taxRate: product.taxRate ?? settings.tax.defaultRate ?? 0,
      },
    };
  });
}

function priceLines(lines, settings, discountPaise) {
  const totals = computeTotals(lines.map((l) => l.doc), {
    discountPaise,
    taxEnabled: settings.tax.enabled,
    taxMode: settings.tax.mode,
    roundOff: settings.orders.roundOffTotal,
  });
  lines.forEach((line, i) => Object.assign(line.doc, totals.lines[i]));
  return totals;
}

/** Find the customer for a sale; create one on the fly for named/credit customers. */
async function resolveCustomer(actor, input, dueNow, settings, session) {
  if (input.customerId) {
    const customer = await Customer.findOne({ _id: input.customerId, shop: actor.shop, active: true }).session(session ?? null);
    if (!customer) throw notFound('Customer');
    return customer;
  }
  if (dueNow > 0) {
    if (!settings.orders.allowCreditSales) throw badRequest('Credit sales are switched off. Collect the full amount.');
    if (!input.customerName?.trim() && !input.customerPhone?.trim()) throw badRequest('Select or add a customer for a credit (udhaar) sale.');
  }
  const phone = input.customerPhone?.trim();
  if (!phone && !(dueNow > 0)) return null; // anonymous walk-in
  let customer = phone ? await Customer.findOne({ shop: actor.shop, phone, active: true }).session(session ?? null) : null;
  if (!customer && input.customerName?.trim()) {
    [customer] = await Customer.create([{ shop: actor.shop, name: input.customerName.trim(), phone: phone || undefined }], { session });
  }
  return customer;
}

/**
 * Finish a sale: deduct stock (once), take payment, post to the customer's khata. Runs inside the caller's transaction.
 * `order` must currently be pending (not yet stock-deducted).
 */
async function settleSale({ actor, order, itemDocs, customer, paidPaise, method, settings, session }) {
  if (order.stockDeducted) throw conflict('Stock for this order was already deducted.');

  order.invoiceNumber = await nextNumber(actor.shop, 'invoice', settings.invoice.prefix, { session });
  for (const item of itemDocs) {
    await applyStockChange({
      shop: actor.shop, productId: item.product, deltaMilli: -item.quantityMilli, type: 'sale',
      reference: { kind: 'order', id: order._id, number: order.orderNumber }, user: actor.id, session,
      allowNegative: settings.stock.allowNegativeStock, unitCostPaise: item.costPaise,
    });
  }

  order.status = 'completed';
  order.completedAt = new Date();
  order.stockDeducted = true;
  order.paidPaise = paidPaise;
  order.paymentMethod = method;
  order.customer = customer?._id;
  if (customer) {
    order.customerName ||= customer.name;
    order.customerPhone ||= customer.phone;
  }
  refreshOrderMoney(order);
  await order.save({ session });
  await OrderItem.updateMany({ order: order._id }, { countsAsSale: true, orderedAt: order.orderedAt }, { session });

  if (paidPaise > 0) {
    await Payment.create([{
      shop: actor.shop, kind: 'sale', direction: 'in', amountPaise: paidPaise, method, order: order._id,
      customer: customer?._id, note: `Payment for ${order.orderNumber}`, user: actor.id,
    }], { session });
  }
  if (customer) {
    await addLedgerEntry({
      shop: actor.shop, customerId: customer._id, type: 'sale', amountPaise: order.totalPaise, order: order._id, orderNumber: order.orderNumber,
      note: `Sale ${order.invoiceNumber}`, user: actor.id, session, date: order.orderedAt,
      inc: { totalOrders: 1, totalPurchasePaise: order.totalPaise },
    });
    if (paidPaise > 0) {
      await addLedgerEntry({
        shop: actor.shop, customerId: customer._id, type: 'payment', amountPaise: -paidPaise, order: order._id, orderNumber: order.orderNumber,
        note: `Paid at sale (${method})`, user: actor.id, session, date: order.orderedAt, inc: { totalPaidPaise: paidPaise },
      });
    }
    await Customer.updateOne({ _id: customer._id }, { lastOrderAt: order.orderedAt }, { session });
  }
}

function resolvePaid(input, totalPaise, status) {
  if (status === 'pending') return 0;
  const method = input.paymentMethod || 'cash';
  const paid = input.paidPaise ?? (method === 'credit' ? 0 : totalPaise);
  if (paid < 0 || paid > totalPaise) throw badRequest('Amount paid cannot be more than the bill total.');
  return paid;
}

export async function createOrder(actor, input) {
  if (input.clientRequestId) {
    const existing = await Order.findOne({ shop: actor.shop, clientRequestId: input.clientRequestId }).select('_id');
    if (existing) return { order: await getOrderDetail(actor.shop, existing._id), duplicate: true };
  }
  const [settings, shop] = await Promise.all([getSettings(actor.shop), Shop.findById(actor.shop)]);
  const status = input.status || 'completed';

  const orderId = await withTransaction(async (session) => {
    const lines = await buildLines(actor.shop, input.items, settings, session);
    const totals = priceLines(lines, settings, input.discountPaise || 0);
    const paidPaise = resolvePaid(input, totals.totalPaise, status);
    const customer = status === 'completed' || input.customerId
      ? await resolveCustomer(actor, input, totals.totalPaise - paidPaise, settings, session)
      : null;

    const [order] = await Order.create([{
      shop: actor.shop,
      orderNumber: await nextNumber(actor.shop, 'order', settings.invoice.orderPrefix, { session }),
      status: 'pending',
      source: input.source || 'manual',
      customer: customer?._id,
      customerName: input.customerName?.trim() || customer?.name,
      customerPhone: input.customerPhone?.trim() || customer?.phone,
      itemCount: lines.length,
      subtotalPaise: totals.subtotalPaise, discountPaise: totals.discountPaise, taxablePaise: totals.taxablePaise,
      taxPaise: totals.taxPaise, roundOffPaise: totals.roundOffPaise, totalPaise: totals.totalPaise, taxMode: settings.tax.mode,
      paymentMethod: input.paymentMethod || settings.orders.defaultPaymentMethod,
      notes: input.notes, clientRequestId: input.clientRequestId, createdBy: actor.id, orderedAt: new Date(),
      shopSnapshot: { name: shop.name, address: shop.address, phone: shop.phone, gstin: shop.gstin, logoUrl: shop.logoUrl },
    }], { session });

    const itemDocs = (await OrderItem.create(lines.map((l) => ({ ...l.doc, order: order._id, orderedAt: order.orderedAt })), { session, ordered: true }));
    if (status === 'completed') {
      await settleSale({ actor, order, itemDocs, customer, paidPaise, method: input.paymentMethod || settings.orders.defaultPaymentMethod, settings, session });
    }
    return order._id;
  });

  if (status === 'completed') checkStockAlerts(actor.shop, input.items.map((i) => i.productId));
  const order = await getOrderDetail(actor.shop, orderId);
  audit(actor, status === 'completed' ? 'order.create' : 'order.hold', 'order', orderId, `${order.orderNumber} · ₹${order.totalPaise / 100}`);
  return { order, duplicate: false };
}

/** Replace the contents of a PENDING order. Completed orders are immutable (use cancel / return). */
export async function updatePendingOrder(actor, orderId, input) {
  const settings = await getSettings(actor.shop);
  await withTransaction(async (session) => {
    const order = await Order.findOne({ _id: orderId, shop: actor.shop }).session(session);
    if (!order) throw notFound('Order');
    if (order.status !== 'pending') throw conflict('Only pending orders can be edited. Cancel or return a completed order instead.');
    const lines = await buildLines(actor.shop, input.items, settings, session);
    const totals = priceLines(lines, settings, input.discountPaise || 0);
    await OrderItem.deleteMany({ order: order._id }, { session });
    await OrderItem.create(lines.map((l) => ({ ...l.doc, order: order._id, orderedAt: order.orderedAt })), { session, ordered: true });
    Object.assign(order, {
      itemCount: lines.length, subtotalPaise: totals.subtotalPaise, discountPaise: totals.discountPaise, taxablePaise: totals.taxablePaise,
      taxPaise: totals.taxPaise, roundOffPaise: totals.roundOffPaise, totalPaise: totals.totalPaise, taxMode: settings.tax.mode,
      customerName: input.customerName?.trim(), customerPhone: input.customerPhone?.trim(), notes: input.notes,
    });
    if (input.customerId) order.customer = input.customerId;
    await order.save({ session });
  });
  audit(actor, 'order.edit', 'order', orderId, 'Pending order edited');
  return getOrderDetail(actor.shop, orderId);
}

/** Turn a pending (held) order into a real sale. */
export async function completePendingOrder(actor, orderId, input) {
  const settings = await getSettings(actor.shop);
  const productIds = [];
  await withTransaction(async (session) => {
    // Claim the order atomically so two taps cannot deduct stock twice.
    const order = await Order.findOneAndUpdate({ _id: orderId, shop: actor.shop, status: 'pending', stockDeducted: false }, { $set: { status: 'pending' } }, { new: true, session });
    if (!order) throw conflict('This order is not pending (it may already be completed or cancelled).');
    const itemDocs = await OrderItem.find({ order: order._id }).session(session);
    const method = input.paymentMethod || order.paymentMethod;
    const paid = resolvePaid({ ...input, paymentMethod: method }, order.totalPaise, 'completed');
    const customer = await resolveCustomer(actor, { ...input, customerId: input.customerId || order.customer, customerName: input.customerName || order.customerName, customerPhone: input.customerPhone || order.customerPhone }, order.totalPaise - paid, settings, session);
    order.orderedAt = new Date();
    await settleSale({ actor, order, itemDocs, customer, paidPaise: paid, method, settings, session });
    productIds.push(...itemDocs.map((i) => i.product));
  });
  checkStockAlerts(actor.shop, productIds);
  audit(actor, 'order.complete', 'order', orderId, 'Pending order completed');
  return getOrderDetail(actor.shop, orderId);
}

/** Customer name / phone / notes / payment method may change after billing; items and prices never do. */
export async function updateOrderDetails(actor, orderId, input) {
  const order = await Order.findOne({ _id: orderId, shop: actor.shop });
  if (!order) throw notFound('Order');
  if (order.status === 'cancelled') throw conflict('A cancelled order cannot be edited.');
  for (const key of ['customerName', 'customerPhone', 'notes', 'paymentMethod']) if (input[key] !== undefined) order[key] = input[key];
  await order.save();
  audit(actor, 'order.update', 'order', orderId, 'Order details updated');
  return getOrderDetail(actor.shop, orderId);
}

export async function cancelOrder(actor, orderId, reason) {
  const settings = await getSettings(actor.shop);
  const productIds = [];
  await withTransaction(async (session) => {
    const order = await Order.findOne({ _id: orderId, shop: actor.shop }).session(session);
    if (!order) throw notFound('Order');
    if (!['pending', 'completed'].includes(order.status)) throw conflict(`A ${order.status.replace('_', ' ')} order cannot be cancelled.`);
    if (order.returnedPaise > 0) throw conflict('This order already has returns. Return the remaining items instead of cancelling.');
    if (order.status === 'completed' && !settings.orders.allowCancelCompleted) throw forbidden('Cancelling completed orders is switched off in Order Settings.');

    const wasCompleted = order.status === 'completed';
    // Atomic claim: only one concurrent cancel can win, so stock is restored exactly once.
    const claimed = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status, returnedPaise: 0 },
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason } },
      { new: false, session },
    );
    if (!claimed) throw conflict('This order was changed by someone else. Please refresh.');

    if (wasCompleted) {
      const items = await OrderItem.find({ order: order._id }).session(session);
      for (const item of items) {
        await applyStockChange({
          shop: actor.shop, productId: item.product, deltaMilli: item.quantityMilli, type: 'order_cancelled',
          reference: { kind: 'order', id: order._id, number: order.orderNumber }, reason: reason || 'Order cancelled', user: actor.id, session, unitCostPaise: item.costPaise,
        });
        productIds.push(item.product);
      }
      await OrderItem.updateMany({ order: order._id }, { countsAsSale: false }, { session });

      const refund = order.paidPaise - order.refundedPaise;
      if (refund > 0) {
        await Payment.create([{
          shop: actor.shop, kind: 'refund', direction: 'out', amountPaise: refund, method: order.paymentMethod === 'credit' ? 'cash' : order.paymentMethod,
          order: order._id, customer: order.customer, note: `Refund for cancelled ${order.orderNumber}`, user: actor.id,
        }], { session });
      }
      if (order.customer) {
        await addLedgerEntry({
          shop: actor.shop, customerId: order.customer, type: 'cancel', amountPaise: -order.totalPaise, order: order._id, orderNumber: order.orderNumber,
          note: `Cancelled ${order.orderNumber}`, user: actor.id, session, inc: { totalOrders: -1, totalPurchasePaise: -order.totalPaise },
        });
        if (refund > 0) {
          await addLedgerEntry({
            shop: actor.shop, customerId: order.customer, type: 'refund', amountPaise: refund, order: order._id, orderNumber: order.orderNumber,
            note: 'Money handed back', user: actor.id, session, inc: { totalPaidPaise: -refund },
          });
        }
      }
      order.refundedPaise += refund;
    }
    order.status = 'cancelled';
    order.cancelledAt = new Date();
    order.cancelReason = reason;
    refreshOrderMoney(order);
    await order.save({ session });
  });
  if (productIds.length) checkStockAlerts(actor.shop, productIds);
  audit(actor, 'order.cancel', 'order', orderId, reason || 'Order cancelled');
  return getOrderDetail(actor.shop, orderId);
}

export async function getOrderDetail(shop, orderId) {
  const order = await Order.findOne({ _id: orderId, shop }).populate('customer', 'name phone balancePaise');
  if (!order) throw notFound('Order');
  const [items, returns] = await Promise.all([
    OrderItem.find({ order: order._id }).sort({ _id: 1 }),
    ReturnRecord.find({ order: order._id }).sort({ createdAt: -1 }),
  ]);
  return { ...order.toJSON(), items: items.map((i) => i.toJSON()), returns: returns.map((r) => r.toJSON()) };
}
