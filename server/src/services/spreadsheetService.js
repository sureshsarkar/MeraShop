import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { Category, InventoryTransaction, Product } from '../models/index.js';
import { UNITS, UNIT_CODES } from '../constants/index.js';
import { rupeesToPaise } from '../utils/money.js';
import { toMilli } from '../utils/qty.js';
import { withTransaction } from '../utils/transaction.js';
import { getSettings } from './basics.js';
import { badRequest } from '../utils/http.js';

const squash = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Plain text of an ExcelJS cell value (handles formulas, rich text, links). */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result);
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('text' in value) return cellText(value.text);
    return '';
  }
  return String(value).trim();
}

export async function readSheet(file) {
  const workbook = new ExcelJS.Workbook();
  try {
    if (/\.csv$/i.test(file.originalname)) await workbook.csv.read(Readable.from(file.buffer));
    else await workbook.xlsx.load(file.buffer);
  } catch {
    throw badRequest('That file could not be read. Use the MeraShop template (.xlsx or .csv).');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) throw badRequest('The file has no data rows.');
  const headers = sheet.getRow(1).values.map((v) => squash(cellText(v)));
  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const record = {};
    row.values.forEach((value, i) => { if (headers[i]) record[headers[i]] = cellText(value); });
    if (Object.values(record).some(Boolean)) rows.push({ line: number, record });
  });
  return rows;
}

// ---- products: columns ---------------------------------------------------------------------------------------------
export const PRODUCT_COLUMNS = [
  { header: 'Name', key: 'name', width: 30 }, { header: 'SKU', key: 'sku', width: 14 }, { header: 'Barcode', key: 'barcode', width: 16 },
  { header: 'Category', key: 'category', width: 18 }, { header: 'Subcategory', key: 'subcategory', width: 18 }, { header: 'Unit', key: 'unit', width: 10 },
  { header: 'Purchase Price', key: 'purchasePrice', width: 15 }, { header: 'Selling Price', key: 'sellingPrice', width: 15 },
  { header: 'Stock', key: 'stock', width: 10 }, { header: 'Min Stock', key: 'minStock', width: 11 }, { header: 'Tax Rate %', key: 'taxRate', width: 11 },
  { header: 'Hindi / Other Names', key: 'aliases', width: 28 }, { header: 'Description', key: 'description', width: 30 },
];
const pick = (rec, ...names) => names.map((n) => rec[n]).find((v) => v !== undefined && v !== '') ?? '';

const UNIT_ALIASES = {
  kg: 'kg', kilo: 'kg', kilogram: 'kg', gm: 'gm', g: 'gm', gram: 'gm', gms: 'gm', l: 'l', ltr: 'l', litre: 'l', liter: 'l', ml: 'ml', millilitre: 'ml',
  piece: 'piece', pcs: 'piece', pc: 'piece', nos: 'piece', packet: 'packet', pkt: 'packet', pack: 'packet', box: 'box', dozen: 'dozen', dz: 'dozen', bundle: 'bundle', meter: 'meter', metre: 'meter', mtr: 'meter', m: 'meter',
};
export const parseUnit = (text) => {
  const key = squash(text);
  if (!key) return 'piece';
  return UNIT_ALIASES[key] || (UNIT_CODES.includes(key) ? key : null);
};

function parseProductRow({ line, record }) {
  const errors = [];
  const name = pick(record, 'name', 'productname', 'product', 'item');
  if (!name) errors.push('Name is required');
  const unit = parseUnit(pick(record, 'unit', 'uom'));
  if (!unit) errors.push(`Unknown unit "${pick(record, 'unit', 'uom')}"`);
  const money = (label, ...keys) => {
    const raw = pick(record, ...keys);
    if (raw === '') return label === 'Selling price' ? NaN : 0;
    const paise = rupeesToPaise(raw);
    if (Number.isNaN(paise) || paise < 0) errors.push(`${label} must be a number`);
    return paise;
  };
  const sellingPricePaise = money('Selling price', 'sellingprice', 'price', 'saleprice', 'mrp', 'rate');
  if (Number.isNaN(sellingPricePaise)) errors.push('Selling price is required');
  const purchasePricePaise = money('Purchase price', 'purchaseprice', 'costprice', 'cost');
  const number = (label, ...keys) => {
    const raw = pick(record, ...keys);
    if (raw === '') return undefined;
    const n = Number(String(raw).replace(/,/g, ''));
    if (!Number.isFinite(n) || n < 0) errors.push(`${label} must be a number`);
    return n;
  };
  const stock = number('Stock', 'stock', 'openingstock', 'quantity', 'qty');
  const minStock = number('Min stock', 'minstock', 'minimumstock', 'reorderlevel');
  const taxRate = number('Tax rate', 'taxrate', 'gst', 'taxrate');
  if (unit && !UNITS[unit].decimal && stock !== undefined && !Number.isInteger(stock)) errors.push(`Stock must be a whole number for ${UNITS[unit].label}`);
  return {
    line, errors,
    data: {
      name, sku: pick(record, 'sku', 'code', 'productcode') || undefined, barcode: pick(record, 'barcode', 'ean') || undefined,
      category: pick(record, 'category'), subcategory: pick(record, 'subcategory'), unit: unit || 'piece',
      purchasePricePaise, sellingPricePaise, stock, minStock, taxRate,
      aliases: String(pick(record, 'hindiothernames', 'aliases', 'hindiname', 'othernames')).split(/[,;|]/).map((s) => s.trim()).filter(Boolean),
      description: pick(record, 'description') || undefined,
    },
  };
}

/** Resolve (and create when missing) a category / subcategory by name. */
export async function ensureCategory(shop, name, parent, session, cache = new Map()) {
  const clean = String(name || '').trim();
  if (!clean) return null;
  const key = `${parent || ''}:${clean.toLowerCase()}`;
  if (cache.has(key)) return cache.get(key);
  let category = await Category.findOne({ shop, parent: parent || null, nameKey: clean.toLowerCase() }).session(session ?? null);
  if (!category) [category] = await Category.create([{ shop, name: clean, parent: parent || null }], { session });
  cache.set(key, category);
  return category;
}

/**
 * Import products from an .xlsx/.csv. Existing products (matched by SKU, barcode or exact name) get their details updated
 * but NEVER their stock - stock only moves through inventory transactions. New products get an "opening" transaction.
 */
export async function importProducts(actor, file, { dryRun = false } = {}) {
  const parsed = (await readSheet(file)).slice(0, 2000).map(parseProductRow);
  const result = { dryRun, total: parsed.length, created: 0, updated: 0, failed: 0, errors: [] };
  const settings = await getSettings(actor.shop);
  const cache = new Map();

  for (const row of parsed) {
    if (row.errors.length) {
      result.failed += 1;
      result.errors.push({ line: row.line, name: row.data.name, messages: row.errors });
      continue;
    }
    if (dryRun) { result.created += 1; continue; }
    try {
      const d = row.data;
      await withTransaction(async (session) => {
        const category = await ensureCategory(actor.shop, d.category, null, session, cache);
        const subcategory = category ? await ensureCategory(actor.shop, d.subcategory, category._id, session, cache) : null;
        const or = [d.sku && { sku: d.sku }, d.barcode && { barcode: d.barcode }, { name: new RegExp(`^${d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }].filter(Boolean);
        const existing = await Product.findOne({ shop: actor.shop, isDeleted: false, $or: or }).session(session);
        const fields = {
          name: d.name, sku: d.sku, barcode: d.barcode, unit: d.unit, sellingPricePaise: d.sellingPricePaise, purchasePricePaise: d.purchasePricePaise,
          category: category?._id, subcategory: subcategory?._id, categoryName: category?.name || 'Uncategorised', description: d.description, aliases: d.aliases,
          ...(d.taxRate !== undefined ? { taxRate: d.taxRate } : {}),
          ...(d.minStock !== undefined ? { minStockMilli: toMilli(d.minStock) } : {}),
        };
        if (existing) {
          await Product.updateOne({ _id: existing._id }, fields, { session });
          result.updated += 1;
          return;
        }
        const stockMilli = toMilli(d.stock || 0);
        const [product] = await Product.create([{ shop: actor.shop, ...fields, minStockMilli: fields.minStockMilli ?? toMilli(settings.stock.defaultMinStock), stockMilli }], { session });
        if (stockMilli > 0) {
          await InventoryTransaction.create([{ shop: actor.shop, product: product._id, productName: product.name, unit: product.unit, type: 'opening', quantityMilli: stockMilli, balanceAfterMilli: stockMilli, reason: 'Imported from spreadsheet', user: actor.id }], { session });
        }
        result.created += 1;
      });
    } catch (error) {
      result.failed += 1;
      result.errors.push({ line: row.line, name: row.data.name, messages: [error.code === 11000 ? 'SKU or barcode already used by another product' : error.message] });
    }
  }
  return result;
}

export function productsWorkbook(products, { template = false } = {}) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Products');
  sheet.columns = PRODUCT_COLUMNS;
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6F1E51' } };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  if (template) {
    sheet.addRow({ name: 'Aata (Wheat Flour)', sku: 'ATA-5', barcode: '', category: 'Groceries', subcategory: 'Flour', unit: 'Kg', purchasePrice: 38, sellingPrice: 45, stock: 50, minStock: 10, taxRate: 0, aliases: 'आटा, atta, aata', description: '' });
    sheet.addRow({ name: 'Sugar', sku: 'SUG-1', category: 'Groceries', unit: 'Packet', purchasePrice: 62, sellingPrice: 75, stock: 20, minStock: 5, aliases: 'चीनी, cheeni' });
    return workbook;
  }
  for (const p of products) {
    sheet.addRow({
      name: p.name, sku: p.sku, barcode: p.barcode, category: p.categoryName, subcategory: p.subcategoryName, unit: UNITS[p.unit]?.label,
      purchasePrice: p.purchasePricePaise / 100, sellingPrice: p.sellingPricePaise / 100, stock: p.stockMilli / 1000, minStock: p.minStockMilli / 1000,
      taxRate: p.taxRate, aliases: (p.aliases || []).join(', '), description: p.description,
    });
  }
  return workbook;
}

export async function sendWorkbook(res, workbook, baseName, format = 'xlsx') {
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'csv') {
    const chunks = [];
    const sink = new (await import('node:stream')).Writable({ write(chunk, _enc, cb) { chunks.push(chunk); cb(); } });
    await workbook.csv.write(sink);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}-${stamp}.csv"`);
    return res.send(Buffer.concat([Buffer.from('﻿'), ...chunks]));
  }
  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${baseName}-${stamp}.xlsx"`);
  return res.send(Buffer.from(buffer));
}

// ---- reports -> Excel ----------------------------------------------------------------------------------------------
const MONEY_FORMAT = '"₹"#,##0.00';

function fillTable(sheet, columns, rows, startRow) {
  const header = sheet.getRow(startRow);
  columns.forEach((c, i) => { header.getCell(i + 1).value = c.label; });
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6F1E51' } };
  rows.forEach((row, r) => {
    columns.forEach((c, i) => {
      const cell = sheet.getRow(startRow + 1 + r).getCell(i + 1);
      const value = row[c.key];
      if (c.type === 'money') { cell.value = (value || 0) / 100; cell.numFmt = MONEY_FORMAT; }
      else if (c.type === 'date') { cell.value = value ? new Date(value) : null; cell.numFmt = 'dd-mmm-yyyy'; }
      else if (c.type === 'percent') { cell.value = (value || 0) / 100; cell.numFmt = '0.0%'; }
      else cell.value = value ?? '';
    });
  });
  columns.forEach((c, i) => { sheet.getColumn(i + 1).width = Math.max(14, c.label.length + 4); });
}

const labelOf = (key) => key.replace(/Paise$/, '').replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());

export function reportWorkbook(report) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Report');
  sheet.getCell('A1').value = report.title;
  sheet.getCell('A1').font = { bold: true, size: 14 };
  let row = 3;
  for (const [key, value] of Object.entries(report.summary || {})) {
    if (typeof value === 'object' && value !== null) continue;
    sheet.getCell(row, 1).value = labelOf(key);
    sheet.getCell(row, 1).font = { bold: true };
    sheet.getCell(row, 2).value = key.endsWith('Paise') ? (value || 0) / 100 : value;
    if (key.endsWith('Paise')) sheet.getCell(row, 2).numFmt = MONEY_FORMAT;
    row += 1;
  }
  if (report.columns?.length) fillTable(sheet, report.columns, report.rows || [], row + 1);
  if (report.type === 'analytics') {
    const extra = (name, columns, rows) => fillTable(workbook.addWorksheet(name), columns, rows, 1);
    extra('Top products', [{ key: 'name', label: 'Product' }, { key: 'quantity', label: 'Qty sold' }, { key: 'revenuePaise', label: 'Revenue', type: 'money' }, { key: 'profitPaise', label: 'Gross profit', type: 'money' }], report.topProducts);
    extra('Slow moving', [{ key: 'name', label: 'Product' }, { key: 'category', label: 'Category' }, { key: 'stock', label: 'Stock' }, { key: 'unit', label: 'Unit' }], report.slowMoving);
    extra('Categories', [{ key: 'category', label: 'Category' }, { key: 'revenuePaise', label: 'Revenue', type: 'money' }, { key: 'profitPaise', label: 'Gross profit', type: 'money' }, { key: 'sharePct', label: 'Share %' }], report.categories);
    extra('Revenue trend', [{ key: 'key', label: 'Period' }, { key: 'orders', label: 'Orders' }, { key: 'salesPaise', label: 'Sales', type: 'money' }], report.revenueTrend);
  }
  return workbook;
}
