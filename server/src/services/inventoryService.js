import { Product, InventoryTransaction } from '../models/index.js';
import { UNITS } from '../constants/index.js';
import { conflict, notFound, badRequest } from '../utils/http.js';
import { fromMilli } from '../utils/qty.js';

/**
 * The ONLY place product stock changes. Every change is an atomic conditional $inc plus one inventory_transactions row,
 * so stock can never move without history and (unless allowed) can never go below zero, even under concurrent sales.
 *
 * deltaMilli: signed change in thousandths of the product's unit.
 */
export async function applyStockChange({
  shop, productId, deltaMilli, type, reference, reason, user, session, allowNegative = false, unitCostPaise = 0,
}) {
  if (!Number.isInteger(deltaMilli) || deltaMilli === 0) throw badRequest('Stock change must be a non-zero quantity.');
  const filter = { _id: productId, shop, isDeleted: false };
  if (deltaMilli < 0 && !allowNegative) filter.stockMilli = { $gte: -deltaMilli };

  const product = await Product.findOneAndUpdate(filter, { $inc: { stockMilli: deltaMilli } }, { new: true, session });
  if (!product) {
    const existing = await Product.findOne({ _id: productId, shop, isDeleted: false }).select('name stockMilli unit').session(session ?? null);
    if (!existing) throw notFound('Product');
    const label = UNITS[existing.unit]?.label || existing.unit;
    throw conflict(`Not enough stock for ${existing.name}. Available: ${fromMilli(existing.stockMilli)} ${label}.`);
  }

  await InventoryTransaction.create([{
    shop,
    product: product._id,
    productName: product.name,
    unit: product.unit,
    type,
    quantityMilli: deltaMilli,
    balanceAfterMilli: product.stockMilli,
    unitCostPaise,
    reference,
    reason,
    user,
  }], { session });
  return product;
}

/** Set stock to a physically counted quantity. Optimistic: fails (409) if stock moved while counting. */
export async function applyStockCount({ shop, productId, countedMilli, reason, user, session }) {
  const current = await Product.findOne({ _id: productId, shop, isDeleted: false }).session(session ?? null);
  if (!current) throw notFound('Product');
  const deltaMilli = countedMilli - current.stockMilli;
  if (deltaMilli === 0) throw badRequest('Counted quantity matches the current stock; nothing to adjust.');
  const product = await Product.findOneAndUpdate(
    { _id: productId, shop, stockMilli: current.stockMilli },
    { $inc: { stockMilli: deltaMilli } },
    { new: true, session },
  );
  if (!product) throw conflict('Stock changed while you were counting. Please try again.');
  await InventoryTransaction.create([{
    shop, product: product._id, productName: product.name, unit: product.unit, type: 'adjustment',
    quantityMilli: deltaMilli, balanceAfterMilli: product.stockMilli, reason, user,
  }], { session });
  return product;
}
