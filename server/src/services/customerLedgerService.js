import { Customer, CustomerTransaction, Order, Payment } from '../models/index.js';
import { SALE_STATUSES } from '../constants/index.js';
import { badRequest, conflict, notFound } from '../utils/http.js';
import { withTransaction } from '../utils/transaction.js';
import { dueOf, paymentStatusOf } from '../utils/pricing.js';

/**
 * Add one khata entry and move the customer's running balance with it, atomically.
 * amountPaise is signed: positive = customer owes more, negative = customer owes less.
 */
export async function addLedgerEntry({ shop, customerId, type, amountPaise, order, orderNumber, note, user, session, inc = {}, date }) {
  const customer = await Customer.findOneAndUpdate(
    { _id: customerId, shop },
    { $inc: { balancePaise: amountPaise, ...inc } },
    { new: true, session },
  );
  if (!customer) throw notFound('Customer');
  await CustomerTransaction.create([{
    shop, customer: customer._id, type, amountPaise, balanceAfterPaise: customer.balancePaise,
    order, orderNumber, note, user, date: date || new Date(),
  }], { session });
  return customer;
}

/** Recalculate and store the due / payment status of an order after any money movement. */
export function refreshOrderMoney(order) {
  order.balanceDuePaise = dueOf(order);
  order.paymentStatus = order.status === 'cancelled'
    ? (order.refundedPaise > 0 ? 'refunded' : 'unpaid')
    : paymentStatusOf({ dueNow: order.balanceDuePaise, netPaid: order.paidPaise - order.refundedPaise });
}

/**
 * Collect a payment against a customer's udhaar. The amount is applied to the oldest unpaid orders first (FIFO);
 * anything beyond the order dues reduces the opening/adjustment balance.
 */
export async function collectPayment(actor, customerId, { amountPaise, method = 'cash', note }) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw badRequest('Enter the amount received.');
  return withTransaction(async (session) => {
    const customer = await Customer.findOne({ _id: customerId, shop: actor.shop }).session(session);
    if (!customer) throw notFound('Customer');
    if (amountPaise > customer.balancePaise) {
      throw conflict(`Payment is more than the outstanding balance of ₹${(customer.balancePaise / 100).toLocaleString('en-IN')}.`);
    }

    let remaining = amountPaise;
    const allocations = [];
    const dueOrders = await Order.find({
      shop: actor.shop, customer: customer._id, status: { $in: SALE_STATUSES }, balanceDuePaise: { $gt: 0 },
    }).sort({ orderedAt: 1 }).session(session);
    for (const order of dueOrders) {
      if (remaining <= 0) break;
      const pay = Math.min(remaining, order.balanceDuePaise);
      order.paidPaise += pay;
      refreshOrderMoney(order);
      await order.save({ session });
      allocations.push({ order: order._id, orderNumber: order.orderNumber, amountPaise: pay });
      remaining -= pay;
    }

    const [payment] = await Payment.create([{
      shop: actor.shop, kind: 'collection', direction: 'in', amountPaise, method, customer: customer._id, allocations, note, user: actor.id,
    }], { session });
    const updated = await addLedgerEntry({
      shop: actor.shop, customerId: customer._id, type: 'payment', amountPaise: -amountPaise, note: note || 'Payment received',
      user: actor.id, session, inc: { totalPaidPaise: amountPaise },
    });
    return { customer: updated, payment };
  });
}
