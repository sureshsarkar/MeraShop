import { Payment, Product, Purchase, PurchaseItem, Supplier } from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/http.js';
import { withTransaction } from '../utils/transaction.js';
import { toMilli, lineAmount } from '../utils/qty.js';
import { UNITS } from '../constants/index.js';
import { applyStockChange } from './inventoryService.js';
import { getSettings, nextNumber, audit } from './basics.js';
import { checkStockAlerts, notifyPurchase } from './notificationService.js';

const statusOf = (total, paid) => (paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid');

export async function createPurchase(actor, input) {
  const settings = await getSettings(actor.shop);
  const productIds = [];

  const purchaseId = await withTransaction(async (session) => {
    let supplier = null;
    if (input.supplierId) {
      supplier = await Supplier.findOne({ _id: input.supplierId, shop: actor.shop, active: true }).session(session);
      if (!supplier) throw notFound('Supplier');
    }
    const products = await Product.find({ _id: { $in: input.items.map((i) => i.productId) }, shop: actor.shop, isDeleted: false }).session(session);
    const byId = new Map(products.map((p) => [String(p._id), p]));

    const lines = input.items.map((item) => {
      const product = byId.get(String(item.productId));
      if (!product) throw notFound('A product in this purchase');
      const quantityMilli = toMilli(item.quantity);
      if (quantityMilli <= 0) throw badRequest(`Enter a quantity for ${product.name}.`);
      if (!UNITS[product.unit]?.decimal && quantityMilli % 1000) throw badRequest(`${product.name} is bought in whole units only.`);
      return { product, quantityMilli, unitCostPaise: item.unitCostPaise, amountPaise: lineAmount(item.unitCostPaise, quantityMilli) };
    });
    const totalPaise = lines.reduce((n, l) => n + l.amountPaise, 0);
    const paidPaise = input.paidPaise ?? totalPaise;
    if (paidPaise > totalPaise) throw badRequest('Amount paid cannot be more than the purchase total.');
    const outstandingPaise = totalPaise - paidPaise;
    if (outstandingPaise > 0 && !supplier) throw badRequest('Select a supplier when part of the purchase is unpaid.');

    const purchaseNumber = await nextNumber(actor.shop, 'purchase', 'PUR', { session });
    const date = input.date ? new Date(input.date) : new Date();
    const [purchase] = await Purchase.create([{
      shop: actor.shop, purchaseNumber, supplier: supplier?._id, supplierName: supplier?.name || input.supplierName,
      supplierInvoice: input.supplierInvoice, date, subtotalPaise: totalPaise, totalPaise, paidPaise, outstandingPaise,
      paymentStatus: statusOf(totalPaise, paidPaise), notes: input.notes, createdBy: actor.id,
    }], { session });

    for (const line of lines) {
      await PurchaseItem.create([{
        shop: actor.shop, purchase: purchase._id, product: line.product._id, name: line.product.name, unit: line.product.unit,
        categoryName: line.product.categoryName, quantityMilli: line.quantityMilli, unitCostPaise: line.unitCostPaise, amountPaise: line.amountPaise, date,
      }], { session });
      await applyStockChange({
        shop: actor.shop, productId: line.product._id, deltaMilli: line.quantityMilli, type: 'purchase',
        reference: { kind: 'purchase', id: purchase._id, number: purchaseNumber }, user: actor.id, session, unitCostPaise: line.unitCostPaise,
      });
      if (settings.stock.updateCostOnPurchase) {
        await Product.updateOne({ _id: line.product._id }, { purchasePricePaise: line.unitCostPaise }, { session });
      }
      productIds.push(line.product._id);
    }

    if (paidPaise > 0) {
      await Payment.create([{
        shop: actor.shop, kind: 'supplier', direction: 'out', amountPaise: paidPaise, method: input.paymentMethod || 'cash',
        purchase: purchase._id, supplier: supplier?._id, note: `Payment for ${purchaseNumber}`, paidAt: date, user: actor.id,
      }], { session });
    }
    if (supplier && outstandingPaise > 0) await Supplier.updateOne({ _id: supplier._id }, { $inc: { balancePaise: outstandingPaise } }, { session });
    return purchase._id;
  });

  const purchase = await Purchase.findById(purchaseId);
  await notifyPurchase(actor.shop, purchase);
  checkStockAlerts(actor.shop, productIds);
  audit(actor, 'purchase.create', 'purchase', purchaseId, `${purchase.purchaseNumber} · ₹${purchase.totalPaise / 100}`);
  return getPurchaseDetail(actor.shop, purchaseId);
}

/** Pay off (part of) what is owed on a purchase. */
export async function addPurchasePayment(actor, purchaseId, { amountPaise, method = 'cash', note }) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw badRequest('Enter the amount paid.');
  await withTransaction(async (session) => {
    const purchase = await Purchase.findOneAndUpdate(
      { _id: purchaseId, shop: actor.shop, status: 'received', outstandingPaise: { $gte: amountPaise } },
      { $inc: { paidPaise: amountPaise, outstandingPaise: -amountPaise } },
      { new: true, session },
    );
    if (!purchase) throw conflict('Purchase not found, cancelled, or the payment is more than the amount still due.');
    purchase.paymentStatus = statusOf(purchase.totalPaise, purchase.paidPaise);
    await purchase.save({ session });
    if (purchase.supplier) await Supplier.updateOne({ _id: purchase.supplier }, { $inc: { balancePaise: -amountPaise } }, { session });
    await Payment.create([{
      shop: actor.shop, kind: 'supplier', direction: 'out', amountPaise, method, purchase: purchase._id, supplier: purchase.supplier,
      note: note || `Payment for ${purchase.purchaseNumber}`, user: actor.id,
    }], { session });
  });
  audit(actor, 'purchase.payment', 'purchase', purchaseId, `₹${amountPaise / 100}`);
  return getPurchaseDetail(actor.shop, purchaseId);
}

/** Cancel a purchase: takes the received stock back out (refused if it has already been sold). */
export async function cancelPurchase(actor, purchaseId, reason) {
  await withTransaction(async (session) => {
    const purchase = await Purchase.findOneAndUpdate(
      { _id: purchaseId, shop: actor.shop, status: 'received' }, { $set: { status: 'cancelled' } }, { new: false, session },
    );
    if (!purchase) throw conflict('Purchase not found or already cancelled.');
    const items = await PurchaseItem.find({ purchase: purchase._id }).session(session);
    for (const item of items) {
      await applyStockChange({
        shop: actor.shop, productId: item.product, deltaMilli: -item.quantityMilli, type: 'purchase_cancelled',
        reference: { kind: 'purchase', id: purchase._id, number: purchase.purchaseNumber }, reason: reason || 'Purchase cancelled', user: actor.id, session,
      });
    }
    await PurchaseItem.updateMany({ purchase: purchase._id }, { isActive: false }, { session });
    if (purchase.supplier && purchase.outstandingPaise > 0) {
      await Supplier.updateOne({ _id: purchase.supplier }, { $inc: { balancePaise: -purchase.outstandingPaise } }, { session });
    }
    if (purchase.paidPaise > 0) {
      await Payment.create([{
        shop: actor.shop, kind: 'supplier', direction: 'in', amountPaise: purchase.paidPaise, purchase: purchase._id, supplier: purchase.supplier,
        note: `Refund for cancelled ${purchase.purchaseNumber}`, user: actor.id,
      }], { session });
    }
    await Purchase.updateOne({ _id: purchase._id }, { outstandingPaise: 0 }, { session });
  });
  audit(actor, 'purchase.cancel', 'purchase', purchaseId, reason || 'Purchase cancelled');
  return getPurchaseDetail(actor.shop, purchaseId);
}

export async function getPurchaseDetail(shop, purchaseId) {
  const purchase = await Purchase.findOne({ _id: purchaseId, shop }).populate('supplier', 'name phone balancePaise');
  if (!purchase) throw notFound('Purchase');
  const [items, payments] = await Promise.all([
    PurchaseItem.find({ purchase: purchase._id }).sort({ _id: 1 }),
    Payment.find({ shop, purchase: purchase._id }).sort({ paidAt: -1 }),
  ]);
  return { ...purchase.toJSON(), items: items.map((i) => i.toJSON()), payments: payments.map((p) => p.toJSON()) };
}
