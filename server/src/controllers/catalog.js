import { Category, InventoryTransaction, OrderItem, Product } from '../models/index.js';
import { asyncHandler, badRequest, conflict, created, escapeRegex, notFound, ok, pageMeta, parsePagination, parseSort } from '../utils/http.js';
import { isWhole, toMilli } from '../utils/qty.js';
import { UNITS } from '../constants/index.js';
import { parseLocalDate, addDays } from '../utils/tz.js';
import { withTransaction } from '../utils/transaction.js';
import { actorOf, audit, getSettings } from '../services/basics.js';
import { applyStockChange, applyStockCount } from '../services/inventoryService.js';
import { checkStockAlerts, notifyStockAdjustment } from '../services/notificationService.js';
import { importProducts, productsWorkbook, sendWorkbook } from '../services/spreadsheetService.js';

/** Packets, boxes, pieces and bundles cannot be counted in fractions. */
function assertFitsUnit(unit, quantity, what = 'Quantity') {
  const info = UNITS[unit];
  if (info && !info.decimal && quantity !== undefined && !isWhole(toMilli(quantity))) throw badRequest(`${what} must be a whole number for ${info.label}.`);
}

// ---- categories ----------------------------------------------------------------------------------------------------
export const listCategories = asyncHandler(async (req, res) => {
  const [categories, counts] = await Promise.all([
    Category.find({ shop: req.user.shop }).sort({ name: 1 }),
    Product.aggregate([{ $match: { shop: req.user.shop, isDeleted: false } }, { $group: { _id: { c: '$category', s: '$subcategory' }, n: { $sum: 1 } } }]),
  ]);
  const count = new Map();
  for (const { _id, n } of counts) {
    if (_id.c) count.set(String(_id.c), (count.get(String(_id.c)) || 0) + n);
    if (_id.s) count.set(String(_id.s), (count.get(String(_id.s)) || 0) + n);
  }
  ok(res, categories.map((c) => ({ ...c.toJSON(), productCount: count.get(String(c._id)) || 0 })));
});

async function assertParent(shop, parentId) {
  if (!parentId) return null;
  const parent = await Category.findOne({ _id: parentId, shop });
  if (!parent) throw notFound('Parent category');
  if (parent.parent) throw badRequest('Subcategories can only be one level deep.');
  return parent;
}

export const createCategory = asyncHandler(async (req, res) => {
  await assertParent(req.user.shop, req.body.parentId);
  const category = await Category.create({ shop: req.user.shop, name: req.body.name, parent: req.body.parentId || null });
  audit(actorOf(req), 'category.create', 'category', category._id, category.name);
  created(res, category);
});

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findOne({ _id: req.params.id, shop: req.user.shop });
  if (!category) throw notFound('Category');
  if (req.body.parentId && String(req.body.parentId) === String(category._id)) throw badRequest('A category cannot be its own parent.');
  await assertParent(req.user.shop, req.body.parentId);
  category.name = req.body.name;
  if (req.body.active !== undefined) category.active = req.body.active;
  if (req.body.parentId !== undefined) category.parent = req.body.parentId || null;
  await category.save();
  if (!category.parent) await Product.updateMany({ shop: req.user.shop, category: category._id }, { categoryName: category.name });
  audit(actorOf(req), 'category.update', 'category', category._id, category.name);
  ok(res, category);
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const category = await Category.findOne({ _id: req.params.id, shop: req.user.shop });
  if (!category) throw notFound('Category');
  const [children, products] = await Promise.all([
    Category.countDocuments({ shop: req.user.shop, parent: category._id }),
    Product.countDocuments({ shop: req.user.shop, isDeleted: false, $or: [{ category: category._id }, { subcategory: category._id }] }),
  ]);
  if (children) throw conflict('Delete or move its subcategories first.');
  if (products) throw conflict(`${products} product${products === 1 ? ' uses' : 's use'} this category. Move them first.`);
  await category.deleteOne();
  audit(actorOf(req), 'category.delete', 'category', category._id, category.name);
  ok(res, { deleted: true });
});

// ---- products ------------------------------------------------------------------------------------------------------
async function resolveCategories(shop, categoryId, subcategoryId) {
  let category = null;
  let subcategory = null;
  if (categoryId) {
    category = await Category.findOne({ _id: categoryId, shop, parent: null });
    if (!category) throw badRequest('Choose a valid category.');
  }
  if (subcategoryId) {
    subcategory = await Category.findOne({ _id: subcategoryId, shop });
    if (!subcategory || !category || String(subcategory.parent) !== String(category._id)) throw badRequest('That subcategory does not belong to the chosen category.');
  }
  return { category, subcategory, categoryName: category?.name || 'Uncategorised' };
}

const cleanAliases = (aliases = []) => [...new Set(aliases.map((a) => a.trim()).filter(Boolean))];

function productFields(body, cats) {
  const fields = {
    name: body.name, aliases: cleanAliases(body.aliases), sku: body.sku, barcode: body.barcode, description: body.description,
    category: cats.category?._id, subcategory: cats.subcategory?._id, categoryName: cats.categoryName,
    sellingPricePaise: body.sellingPricePaise, purchasePricePaise: body.purchasePricePaise ?? 0,
    taxRate: body.taxRate ?? undefined, unit: body.unit, supplier: body.supplierId, status: body.status, imageUrl: body.imageUrl,
  };
  if (body.minStock !== undefined) fields.minStockMilli = toMilli(body.minStock);
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
}

function productFilter(shop, q) {
  const filter = { shop, isDeleted: false };
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ name: rx }, { aliases: rx }, { sku: rx }, { barcode: rx }, { categoryName: rx }];
  }
  if (q.category) filter.$and = [{ $or: [{ category: q.category }, { subcategory: q.category }] }];
  if (q.status) filter.status = q.status;
  if (q.stock === 'out') filter.stockMilli = { $lte: 0 };
  if (q.stock === 'in') filter.stockMilli = { $gt: 0 };
  if (q.stock === 'low') filter.$expr = { $and: [{ $gt: ['$stockMilli', 0] }, { $lte: ['$stockMilli', '$minStockMilli'] }] };
  return filter;
}

/** Purchase (cost) prices reveal the shop's margin, so staff who only bill customers do not receive them. */
const COST_VISIBLE_TO = ['manage_products', 'manage_purchases', 'manage_inventory', 'view_reports'];
const withoutCost = (req, product) => {
  const plain = typeof product.toJSON === 'function' ? product.toJSON() : { ...product };
  if (!COST_VISIBLE_TO.some((p) => req.permissions.includes(p))) delete plain.purchasePricePaise;
  return plain;
};

export const listProducts = asyncHandler(async (req, res) => {
  const filter = productFilter(req.user.shop, req.query);
  // `all=true` is used by the billing screen, which keeps the active catalogue in memory for instant search.
  if (req.query.all) {
    const products = await Product.find({ ...filter, status: 'active' }).sort({ name: 1 }).limit(5000);
    return ok(res, products.map((p) => withoutCost(req, p)));
  }
  const page = parsePagination(req.query);
  const sort = parseSort(req.query.sort, ['name', 'sellingPricePaise', 'purchasePricePaise', 'stockMilli', 'createdAt', 'categoryName'], { name: 1, _id: 1 });
  const [rows, total] = await Promise.all([Product.find(filter).sort(sort).skip(page.skip).limit(page.limit), Product.countDocuments(filter)]);
  ok(res, rows.map((p) => withoutCost(req, p)), pageMeta(page, total));
});

export const lookupProduct = asyncHandler(async (req, res) => {
  const code = String(req.query.code || '').trim();
  if (!code) throw badRequest('Enter a barcode or SKU.');
  const product = await Product.findOne({ shop: req.user.shop, isDeleted: false, status: 'active', $or: [{ barcode: code }, { sku: code }] });
  if (!product) throw notFound('Product');
  ok(res, withoutCost(req, product));
});

export const getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, shop: req.user.shop, isDeleted: false }).populate('supplier', 'name phone').populate('subcategory', 'name');
  if (!product) throw notFound('Product');
  const since = addDays(new Date(), -30);
  const [history, sold] = await Promise.all([
    InventoryTransaction.find({ shop: req.user.shop, product: product._id }).sort({ createdAt: -1 }).limit(20),
    OrderItem.aggregate([
      { $match: { shop: req.user.shop, product: product._id, countsAsSale: true, orderedAt: { $gte: since } } },
      { $group: { _id: null, qtyMilli: { $sum: { $subtract: ['$quantityMilli', '$returnedQtyMilli'] } }, revenuePaise: { $sum: '$totalPaise' } } },
    ]),
  ]);
  ok(res, { ...withoutCost(req, product), history, last30Days: { quantity: (sold[0]?.qtyMilli || 0) / 1000, revenuePaise: sold[0]?.revenuePaise || 0 } });
});

export const createProduct = asyncHandler(async (req, res) => {
  const settings = await getSettings(req.user.shop);
  const cats = await resolveCategories(req.user.shop, req.body.categoryId, req.body.subcategoryId);
  assertFitsUnit(req.body.unit || 'piece', req.body.stock, 'Opening stock');
  assertFitsUnit(req.body.unit || 'piece', req.body.minStock, 'Low-stock alert level');
  const openingMilli = toMilli(req.body.stock || 0);
  const product = await withTransaction(async (session) => {
    const [doc] = await Product.create([{
      shop: req.user.shop, ...productFields(req.body, cats),
      minStockMilli: req.body.minStock !== undefined ? toMilli(req.body.minStock) : toMilli(settings.stock.defaultMinStock),
      stockMilli: openingMilli,
    }], { session });
    if (openingMilli > 0) {
      await InventoryTransaction.create([{
        shop: req.user.shop, product: doc._id, productName: doc.name, unit: doc.unit, type: 'opening', quantityMilli: openingMilli,
        balanceAfterMilli: openingMilli, unitCostPaise: doc.purchasePricePaise, reason: 'Opening stock', user: req.user._id,
      }], { session });
    }
    return doc;
  });
  audit(actorOf(req), 'product.create', 'product', product._id, product.name);
  created(res, product);
});

export const updateProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, shop: req.user.shop, isDeleted: false });
  if (!product) throw notFound('Product');
  const cats = await resolveCategories(req.user.shop, req.body.categoryId, req.body.subcategoryId);
  const fields = productFields(req.body, cats);
  // Fields the form cleared must really clear.
  const unset = {};
  for (const key of ['sku', 'barcode', 'description', 'imageUrl']) if (!(key in fields)) unset[key] = 1;
  if (!fields.category) { unset.category = 1; unset.subcategory = 1; }
  if (!fields.subcategory) unset.subcategory = 1;
  if (req.body.taxRate === null || req.body.taxRate === undefined) unset.taxRate = 1;
  Object.assign(product, fields);
  for (const key of Object.keys(unset)) product.set(key, undefined);
  await product.save(); // stock is untouched: it only changes through inventory transactions
  audit(actorOf(req), 'product.update', 'product', product._id, product.name);
  ok(res, product);
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOneAndUpdate(
    { _id: req.params.id, shop: req.user.shop, isDeleted: false }, { isDeleted: true, deletedAt: new Date(), status: 'inactive' }, { new: true },
  );
  if (!product) throw notFound('Product');
  audit(actorOf(req), 'product.delete', 'product', product._id, product.name);
  ok(res, { deleted: true });
});

export const bulkProducts = asyncHandler(async (req, res) => {
  const { ids, action } = req.body;
  const filter = { _id: { $in: ids }, shop: req.user.shop, isDeleted: false };
  let update;
  if (action === 'delete') update = { isDeleted: true, deletedAt: new Date(), status: 'inactive' };
  else if (action === 'activate') update = { status: 'active' };
  else if (action === 'deactivate') update = { status: 'inactive' };
  else if (action === 'set_min_stock') {
    if (req.body.minStock === undefined) throw badRequest('Enter the minimum stock level.');
    update = { minStockMilli: toMilli(req.body.minStock) };
  } else {
    const cats = await resolveCategories(req.user.shop, req.body.categoryId, undefined);
    if (!cats.category) throw badRequest('Choose a category.');
    update = { category: cats.category._id, categoryName: cats.categoryName, $unset: { subcategory: 1 } };
  }
  const result = await Product.updateMany(filter, update);
  audit(actorOf(req), `product.bulk_${action}`, 'product', undefined, `${result.modifiedCount} products`);
  ok(res, { modified: result.modifiedCount });
});

export const uploadProductImage = asyncHandler(async (req, res) => {
  const product = await Product.findOneAndUpdate({ _id: req.params.id, shop: req.user.shop, isDeleted: false }, { imageUrl: req.file.publicUrl }, { new: true });
  if (!product) throw notFound('Product');
  ok(res, product);
});

export const importProductsHandler = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose a file to import.');
  const result = await importProducts(actorOf(req), req.file, { dryRun: req.query.dryRun === 'true' });
  if (!result.dryRun) audit(actorOf(req), 'product.import', 'product', undefined, `${result.created} created, ${result.updated} updated, ${result.failed} failed`);
  ok(res, result);
});

export const exportProducts = asyncHandler(async (req, res) => {
  const products = await Product.find(productFilter(req.user.shop, req.query)).sort({ name: 1 }).limit(20000).populate('subcategory', 'name').lean({ virtuals: false });
  const rows = products.map((p) => ({ ...p, subcategoryName: p.subcategory?.name }));
  await sendWorkbook(res, productsWorkbook(rows), 'merashop-products', req.query.format === 'csv' ? 'csv' : 'xlsx');
});

export const productTemplate = asyncHandler(async (_req, res) => {
  await sendWorkbook(res, productsWorkbook([], { template: true }), 'merashop-product-template', 'xlsx');
});

// ---- inventory -----------------------------------------------------------------------------------------------------
export const listInventory = asyncHandler(async (req, res) => {
  const page = parsePagination(req.query, { defaultLimit: 25 });
  const filter = { shop: req.user.shop };
  if (req.query.product) filter.product = req.query.product;
  if (req.query.type) filter.type = req.query.type;
  const tz = req.timezone;
  const from = parseLocalDate(req.query.from, tz);
  const to = parseLocalDate(req.query.to, tz);
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lt: addDays(to, 1, tz) }) };
  const [rows, total] = await Promise.all([InventoryTransaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip(page.skip).limit(page.limit), InventoryTransaction.countDocuments(filter)]);
  ok(res, rows, pageMeta(page, total));
});

export const inventorySummary = asyncHandler(async (req, res) => {
  const [row] = await Product.aggregate([
    { $match: { shop: req.user.shop, isDeleted: false } },
    { $group: {
      _id: null, products: { $sum: 1 }, units: { $sum: '$stockMilli' },
      costValue: { $sum: { $round: [{ $divide: [{ $multiply: ['$purchasePricePaise', '$stockMilli'] }, 1000] }, 0] } },
      retailValue: { $sum: { $round: [{ $divide: [{ $multiply: ['$sellingPricePaise', '$stockMilli'] }, 1000] }, 0] } },
      low: { $sum: { $cond: [{ $and: [{ $gt: ['$stockMilli', 0] }, { $lte: ['$stockMilli', '$minStockMilli'] }] }, 1, 0] } },
      out: { $sum: { $cond: [{ $lte: ['$stockMilli', 0] }, 1, 0] } },
    } },
  ]);
  ok(res, {
    products: row?.products || 0, totalUnits: (row?.units || 0) / 1000, stockValuePaise: row?.costValue || 0,
    retailValuePaise: row?.retailValue || 0, lowStock: row?.low || 0, outOfStock: row?.out || 0,
  });
});

const NEGATIVE = { stock_out: true, damaged: true, wasted: true };

export const adjustStock = asyncHandler(async (req, res) => {
  const { productId, type, quantity, reason } = req.body;
  const settings = await getSettings(req.user.shop);
  const actor = actorOf(req);
  const existing = await Product.findOne({ _id: productId, shop: req.user.shop, isDeleted: false });
  if (!existing) throw notFound('Product');
  assertFitsUnit(existing.unit, quantity);

  const result = await withTransaction(async (session) => {
    if (type === 'adjustment') return applyStockCount({ shop: req.user.shop, productId, countedMilli: toMilli(quantity), reason, user: req.user._id, session });
    return applyStockChange({
      shop: req.user.shop, productId, deltaMilli: (NEGATIVE[type] ? -1 : 1) * toMilli(quantity), type, reason, user: req.user._id, session,
      allowNegative: settings.stock.allowNegativeStock, unitCostPaise: existing.purchasePricePaise,
    });
  });
  const delta = result.stockMilli - existing.stockMilli;
  await notifyStockAdjustment(req.user.shop, result, delta, type, reason);
  checkStockAlerts(req.user.shop, [productId]);
  audit(actor, `inventory.${type}`, 'product', productId, `${result.name}: ${delta / 1000}`, { reason });
  ok(res, result);
});
