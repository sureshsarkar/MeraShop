import { Order, OrderItem, Payment, ReturnRecord } from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/http.js';
import { withTransaction } from '../utils/transaction.js';
import { toMilli, proRata } from '../utils/qty.js';
import { applyStockChange } from './inventoryService.js';
import { addLedgerEntry, refreshOrderMoney } from './customerLedgerService.js';
import { nextNumber, audit } from './basics.js';
import { checkStockAlerts } from './notificationService.js';
import { getOrderDetail } from './orderService.js';

/**
 * Full or partial return against a completed order.
 *  - Quantities are claimed with an optimistic check, so the same units can never be returned twice.
 *  - Only items marked `resalable` go back on the shelf; damaged goods are NOT restocked.
 *  - The refund first cancels out any unpaid udhaar on the order; only the rest is handed back as cash.
 */
export async function createReturn(actor, orderId, input) {
  const ids = input.items.map((i) => String(i.orderItemId));
  if (new Set(ids).size !== ids.length) throw badRequest('Each product can appear only once in a return.');
  const restocked = [];

  const returnId = await withTransaction(async (session) => {
    const order = await Order.findOne({ _id: orderId, shop: actor.shop, status: { $in: ['completed', 'partially_returned'] } }).session(session);
    if (!order) throw conflict('Only completed orders can be returned.');
    const items = await OrderItem.find({ order: order._id }).session(session);
    const byId = new Map(items.map((i) => [String(i._id), i]));
    const returnNumber = await nextNumber(actor.shop, 'return', 'RET', { session });

    const lines = [];
    let refundSum = 0;
    for (const line of input.items) {
      const item = byId.get(String(line.orderItemId));
      if (!item) throw badRequest('One of the returned items is not part of this order.');
      const qtyMilli = toMilli(line.quantity);
      const remaining = item.quantityMilli - item.returnedQtyMilli;
      if (qtyMilli <= 0) throw badRequest(`Enter a return quantity for ${item.name}.`);
      if (qtyMilli > remaining) throw conflict(`Only ${remaining / 1000} ${item.unit} of ${item.name} can still be returned.`);

      const refundPaise = qtyMilli === remaining ? item.totalPaise - item.returnedPaise : proRata(item.totalPaise, qtyMilli, item.quantityMilli);
      const claimed = await OrderItem.updateOne(
        { _id: item._id, returnedQtyMilli: item.returnedQtyMilli },
        { $inc: { returnedQtyMilli: qtyMilli, returnedPaise: refundPaise, restockedQtyMilli: line.resalable ? qtyMilli : 0 } },
        { session },
      );
      if (!claimed.modifiedCount) throw conflict(`${item.name} was just returned by someone else. Please refresh.`);
      item.returnedQtyMilli += qtyMilli;
      item.returnedPaise += refundPaise;

      if (line.resalable) {
        await applyStockChange({
          shop: actor.shop, productId: item.product, deltaMilli: qtyMilli, type: 'sales_return',
          reference: { kind: 'return', id: order._id, number: returnNumber }, reason: line.reason || input.reason, user: actor.id, session, unitCostPaise: item.costPaise,
        });
        restocked.push(item.product);
      }
      refundSum += refundPaise;
      lines.push({ orderItem: item._id, product: item.product, name: item.name, unit: item.unit, quantityMilli: qtyMilli, refundPaise, resalable: !!line.resalable, reason: line.reason });
    }

    // When the last unit comes back, refund whatever is left of the bill (this also settles any rounding-off).
    const allReturned = items.every((i) => i.returnedQtyMilli === i.quantityMilli);
    const refundPaise = allReturned ? order.totalPaise - order.returnedPaise : refundSum;
    const reducedDuePaise = Math.min(order.balanceDuePaise, refundPaise);
    const cashRefundPaise = refundPaise - reducedDuePaise;

    const [record] = await ReturnRecord.create([{
      shop: actor.shop, returnNumber, order: order._id, orderNumber: order.orderNumber, customer: order.customer, items: lines,
      refundPaise, reducedDuePaise, cashRefundPaise, refundMethod: input.refundMethod || 'cash', reason: input.reason, createdBy: actor.id,
    }], { session });

    order.returnedPaise += refundPaise;
    order.refundedPaise += cashRefundPaise;
    order.status = allReturned ? 'returned' : 'partially_returned';
    refreshOrderMoney(order);
    await order.save({ session });

    if (cashRefundPaise > 0) {
      await Payment.create([{
        shop: actor.shop, kind: 'refund', direction: 'out', amountPaise: cashRefundPaise, method: input.refundMethod || 'cash',
        order: order._id, customer: order.customer, note: `Refund for ${returnNumber}`, user: actor.id,
      }], { session });
    }
    if (order.customer) {
      await addLedgerEntry({
        shop: actor.shop, customerId: order.customer, type: 'return', amountPaise: -refundPaise, order: order._id, orderNumber: order.orderNumber,
        note: `Return ${returnNumber}`, user: actor.id, session, inc: { totalPurchasePaise: -refundPaise },
      });
      if (cashRefundPaise > 0) {
        await addLedgerEntry({
          shop: actor.shop, customerId: order.customer, type: 'refund', amountPaise: cashRefundPaise, order: order._id, orderNumber: order.orderNumber,
          note: 'Refund handed back', user: actor.id, session, inc: { totalPaidPaise: -cashRefundPaise },
        });
      }
    }
    return record._id;
  });

  if (restocked.length) checkStockAlerts(actor.shop, restocked);
  const record = await ReturnRecord.findById(returnId);
  audit(actor, 'order.return', 'order', orderId, `${record.returnNumber} · ₹${record.refundPaise / 100}`, { items: record.items.length });
  return { return: record, order: await getOrderDetail(actor.shop, orderId) };
}

export async function getReturnOrder404(shop, orderId) {
  const order = await Order.findOne({ _id: orderId, shop });
  if (!order) throw notFound('Order');
  return order;
}
