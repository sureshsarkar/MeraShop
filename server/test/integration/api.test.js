import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, testDatabaseUri } from './helpers.js';

const uri = testDatabaseUri();

describe('MeraShop API (real MongoDB)', { skip: uri ? false : 'No MongoDB configured (set MONGODB_URI in server/.env or MONGODB_URI_TEST)' }, () => {
  let app;
  let owner;
  let ids = {};

  const product = (name, extra = {}) => owner('POST', '/products', { name, unit: 'kg', sellingPricePaise: 9000, purchasePricePaise: 7000, stock: 50, minStock: 5, ...extra });
  const stockOf = async (id) => (await owner('GET', `/products/${id}`)).data.stock;

  before(async () => {
    app = await startServer(uri);
    const reg = await app.anonymous('POST', '/auth/register', { name: 'Test Owner', email: 'owner@test.example', password: 'Passw0rd!', shopName: 'Test Kirana' });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    owner = app.as(reg.data.token);
  });
  after(async () => { await app?.stop(); });

  test('auth: login, wrong password, protected routes, /me', async () => {
    assert.equal((await app.anonymous('GET', '/products')).status, 401);
    const bad = await app.anonymous('POST', '/auth/login', { email: 'owner@test.example', password: 'wrong-password1' });
    assert.equal(bad.status, 401);
    const ok = await app.anonymous('POST', '/auth/login', { email: 'owner@test.example', password: 'Passw0rd!' });
    assert.equal(ok.status, 200);
    const me = await app.as(ok.data.token)('GET', '/auth/me');
    assert.equal(me.data.user.role, 'owner');
    assert.equal(me.data.shop.name, 'Test Kirana');
    assert.ok(me.data.user.permissions.includes('manage_staff'));
    assert.equal((await app.anonymous('POST', '/auth/register', { name: 'X', email: 'owner@test.example', password: 'Passw0rd!', shopName: 'Dup' })).status, 409);
  });

  test('catalogue: products store money as paise and stock as quantity', async () => {
    const atta = await product('Aata (Wheat Flour)', { aliases: ['आटा', 'atta'] });
    assert.equal(atta.status, 201, JSON.stringify(atta.body));
    assert.equal(atta.data.stock, 50);
    assert.equal(atta.data.sellingPricePaise, 9000);
    const aloo = await product('Aloo (Potato)', { sellingPricePaise: 1500, aliases: ['आलू'] });
    const chini = await product('Chini (Sugar Packet)', { unit: 'packet', sellingPricePaise: 7500, stock: 20, aliases: ['चीनी'] });
    const dup = await product('Aata (Wheat Flour)', { sku: 'X1' });
    assert.equal(dup.status, 201); // same name is allowed; SKU / barcode must be unique
    assert.equal((await product('Other', { sku: 'X1' })).status, 409);
    ids = { atta: atta.data._id, aloo: aloo.data._id, chini: chini.data._id };
    assert.equal((await owner('POST', '/products', { name: 'Bad', sellingPricePaise: -5 })).status, 400);
    assert.equal((await product('Packet decimals', { unit: 'packet', stock: 1.5 })).status, 400, 'whole units only');
  });

  test('voice example: spoken line totals win and the bill is ₹560; stock is deducted exactly once', async () => {
    const body = {
      source: 'voice', clientRequestId: 'voice-req-0001', paymentMethod: 'cash',
      items: [
        { productId: ids.atta, quantity: 5, amountPaise: 44500 },
        { productId: ids.aloo, quantity: 3, amountPaise: 4000 },
        { productId: ids.chini, quantity: 1, amountPaise: 7500 },
      ],
    };
    const res = await owner('POST', '/orders', body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.data.totalPaise, 56000);
    assert.equal(res.data.status, 'completed');
    assert.equal(res.data.paymentStatus, 'paid');
    assert.equal(res.data.source, 'voice');
    assert.equal(res.data.items.length, 3);
    assert.equal(res.data.items[0].amountPaise, 44500);
    assert.match(res.data.orderNumber, /\d/);

    assert.equal(await stockOf(ids.atta), 45);
    assert.equal(await stockOf(ids.aloo), 47);
    assert.equal(await stockOf(ids.chini), 19);

    // The same request id again (double tap / retry) returns the same order and does NOT deduct again.
    const again = await owner('POST', '/orders', body);
    assert.equal(again.status, 200);
    assert.equal(again.body.duplicate, true);
    assert.equal(again.data._id, res.data._id);
    assert.equal(await stockOf(ids.atta), 45);
    ids.voiceOrder = res.data._id;
  });

  test('stock can never go negative by default; failed orders change nothing', async () => {
    const res = await owner('POST', '/orders', { items: [{ productId: ids.atta, quantity: 100 }] });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /stock/i);
    assert.equal(await stockOf(ids.atta), 45);
    const mixed = await owner('POST', '/orders', { items: [{ productId: ids.aloo, quantity: 1 }, { productId: ids.atta, quantity: 100 }] });
    assert.equal(mixed.status, 409);
    assert.equal(await stockOf(ids.aloo), 47, 'the first line must be rolled back');
  });

  test('order snapshots survive product edits', async () => {
    await owner('PATCH', `/products/${ids.aloo}`, { name: 'Aloo (Potato)', unit: 'kg', sellingPricePaise: 9999 });
    const order = await owner('GET', `/orders/${ids.voiceOrder}`);
    const line = order.data.items.find((i) => i.name.startsWith('Aloo'));
    assert.equal(line.amountPaise, 4000);
    await owner('PATCH', `/products/${ids.aloo}`, { name: 'Aloo (Potato)', unit: 'kg', sellingPricePaise: 1500 });
  });

  test('udhaar: credit sale creates a customer ledger entry; collection pays oldest bills first', async () => {
    assert.equal((await owner('POST', '/orders', { items: [{ productId: ids.aloo, quantity: 2 }], paymentMethod: 'credit' })).status, 400, 'credit needs a customer');
    const sale = await owner('POST', '/orders', { customerName: 'Ramesh', customerPhone: '9876500001', paymentMethod: 'credit', items: [{ productId: ids.aloo, quantity: 2 }] });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.data.totalPaise, 3000);
    assert.equal(sale.data.paidPaise, 0);
    assert.equal(sale.data.balanceDuePaise, 3000);
    assert.equal(sale.data.paymentStatus, 'unpaid');

    const customers = await owner('GET', '/customers?search=Ramesh');
    const customer = customers.data[0];
    assert.equal(customer.balancePaise, 3000);

    const partial = await owner('POST', `/customers/${customer._id}/payments`, { amountPaise: 1000, method: 'cash' });
    assert.equal(partial.status, 201, JSON.stringify(partial.body));
    assert.equal((await owner('GET', `/customers/${customer._id}`)).data.balancePaise, 2000);
    assert.equal((await owner('POST', `/customers/${customer._id}/payments`, { amountPaise: 999999, method: 'cash' })).status, 409, 'cannot collect more than owed');

    const udhaar = await owner('GET', '/udhaar');
    assert.equal(udhaar.data.summary.outstandingPaise, 2000);
    const ledger = await owner('GET', `/customers/${customer._id}/ledger`);
    assert.deepEqual(ledger.data.map((l) => l.type).sort(), ['payment', 'sale']);
    ids.ramesh = customer._id;
    ids.rameshOrder = sale.data._id;
  });

  test('cancel restores stock and clears the udhaar', async () => {
    const before = await stockOf(ids.aloo);
    const cancelled = await owner('POST', `/orders/${ids.rameshOrder}/cancel`, { reason: 'wrong bill' });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.data.status, 'cancelled');
    assert.equal(await stockOf(ids.aloo), before + 2);
    assert.equal((await owner('GET', `/customers/${ids.ramesh}`)).data.balancePaise, 0);
    assert.equal((await owner('POST', `/orders/${ids.rameshOrder}/cancel`, {})).status >= 400, true, 'cannot cancel twice');
  });

  test('returns: resalable goods go back on the shelf, damaged goods do not', async () => {
    const sale = await owner('POST', '/orders', { items: [{ productId: ids.atta, quantity: 4 }], paymentMethod: 'cash' });
    const order = (await owner('GET', `/orders/${sale.data._id}`)).data;
    const item = order.items[0];
    const start = await stockOf(ids.atta);

    const r1 = await owner('POST', `/orders/${order._id}/returns`, { items: [{ orderItemId: item._id, quantity: 1, resalable: true }], refundMethod: 'cash' });
    assert.equal(r1.status, 201, JSON.stringify(r1.body));
    assert.equal(await stockOf(ids.atta), start + 1);

    const r2 = await owner('POST', `/orders/${order._id}/returns`, { items: [{ orderItemId: item._id, quantity: 1, resalable: false, reason: 'damaged' }], refundMethod: 'cash' });
    assert.equal(r2.status, 201, JSON.stringify(r2.body));
    assert.equal(await stockOf(ids.atta), start + 1, 'damaged return must not be restocked');

    const after = (await owner('GET', `/orders/${order._id}`)).data;
    assert.equal(after.status, 'partially_returned');
    assert.equal(after.returnedPaise, 18000);
    assert.equal((await owner('POST', `/orders/${order._id}/returns`, { items: [{ orderItemId: item._id, quantity: 5, resalable: true }] })).status, 409, 'cannot return more than bought');
  });

  test('held (pending) orders do not touch stock until completed', async () => {
    const start = await stockOf(ids.chini);
    const held = await owner('POST', '/orders', { status: 'pending', items: [{ productId: ids.chini, quantity: 2 }] });
    assert.equal(held.status, 201, JSON.stringify(held.body));
    assert.equal(held.data.status, 'pending');
    assert.equal(await stockOf(ids.chini), start);
    const done = await owner('POST', `/orders/${held.data._id}/complete`, { paidPaise: 15000, paymentMethod: 'upi' });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.data.status, 'completed');
    assert.equal(await stockOf(ids.chini), start - 2);
    assert.equal((await owner('POST', `/orders/${held.data._id}/complete`, {})).status >= 400, true, 'cannot complete twice (stock is deducted once)');
    assert.equal(await stockOf(ids.chini), start - 2);
  });

  test('inventory: adjustments are logged, counts set the stock, damaged is a write-off', async () => {
    const stockIn = await owner('POST', '/inventory/adjust', { productId: ids.aloo, type: 'stock_in', quantity: 10, reason: 'restock' });
    assert.equal(stockIn.status, 200, JSON.stringify(stockIn.body));
    const count = await owner('POST', '/inventory/adjust', { productId: ids.aloo, type: 'adjustment', quantity: 30, reason: 'monthly count' });
    assert.equal(count.status, 200);
    assert.equal(await stockOf(ids.aloo), 30);
    assert.equal((await owner('POST', '/inventory/adjust', { productId: ids.aloo, type: 'damaged', quantity: 1 })).status, 400, 'reason required');
    assert.equal((await owner('POST', '/inventory/adjust', { productId: ids.aloo, type: 'stock_out', quantity: 9999, reason: 'x' })).status, 409);
    const history = await owner('GET', `/inventory/transactions?product=${ids.aloo}`);
    assert.ok(history.data.length >= 3);
    const summary = await owner('GET', '/inventory/summary');
    assert.ok(summary.data.products >= 3);
  });

  test('purchases add stock and track what you owe the supplier', async () => {
    const supplier = await owner('POST', '/suppliers', { name: 'Gupta Wholesale', phone: '9811100001' });
    assert.equal(supplier.status, 201, JSON.stringify(supplier.body));
    const start = await stockOf(ids.atta);
    const purchase = await owner('POST', '/purchases', { supplierId: supplier.data._id, items: [{ productId: ids.atta, quantity: 20, unitCostPaise: 7200 }], paidPaise: 100000, paymentMethod: 'cash' });
    assert.equal(purchase.status, 201, JSON.stringify(purchase.body));
    assert.equal(purchase.data.totalPaise, 144000);
    assert.equal(purchase.data.outstandingPaise, 44000);
    assert.equal(await stockOf(ids.atta), start + 20);
    const paid = await owner('POST', `/purchases/${purchase.data._id}/payments`, { amountPaise: 44000, method: 'upi' });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.equal(paid.data.paymentStatus, 'paid');
    const cancelled = await owner('POST', `/purchases/${purchase.data._id}/cancel`, {});
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(await stockOf(ids.atta), start);
  });

  test('expenses, dashboard and reports use real data', async () => {
    assert.equal((await owner('POST', '/expenses', { title: 'December rent', category: 'Shop Rent', amountPaise: 500000 })).status, 201);
    assert.equal((await owner('POST', '/expenses', { title: 'Bad', category: 'Shop Rent', amountPaise: 0 })).status, 400);

    const dash = await owner('GET', '/dashboard');
    assert.equal(dash.status, 200, JSON.stringify(dash.body));
    assert.ok(dash.data.stats.todaySalesPaise > 0);
    assert.equal(dash.data.stats.todayExpensesPaise, 500000);
    assert.equal(dash.data.charts.weekly.length, 7);
    assert.ok(dash.data.recentOrders.length > 0);

    const profit = await owner('GET', '/reports/profit?range=today');
    assert.equal(profit.status, 200, JSON.stringify(profit.body));
    const s = profit.data.summary;
    assert.equal(s.netProfitPaise, s.grossProfitPaise - s.expensesPaise - s.otherCostsPaise, 'net = gross - expenses - write-offs');
    assert.ok(s.grossProfitPaise <= s.revenuePaise, 'gross profit is never more than revenue');

    for (const type of ['sales', 'products', 'categories', 'purchases', 'expenses', 'inventory', 'customers', 'purchase-vs-sales', 'udhaar', 'analytics']) {
      const r = await owner('GET', `/reports/${type}?range=last30`);
      assert.equal(r.status, 200, `${type}: ${JSON.stringify(r.body)}`);
      assert.ok(r.data.title, type);
    }
    const xlsx = await owner('GET', '/reports/sales/export?range=last30');
    assert.equal(xlsx.status, 200);
    assert.match(xlsx.raw.headers.get('content-type'), /spreadsheetml/);
    assert.equal((await owner('GET', '/reports/nonsense')).status, 404);
  });

  test('excel import: dry run saves nothing, real run upserts by SKU', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Products');
    const template = await owner('GET', '/products/import-template');
    assert.equal(template.status, 200);
    ws.addRow(['Name', 'SKU', 'Unit', 'Selling Price', 'Purchase Price', 'Stock']);
    ws.addRow(['Imported Rice', 'RICE-1', 'kg', 60, 48, 25]);
    ws.addRow(['', 'BAD', 'kg', 10, 5, 1]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const send = async (query) => {
      const form = new FormData();
      form.append('file', new Blob([buffer]), 'p.xlsx');
      const res = await fetch(`${app.base}/products/import${query}`, { method: 'POST', headers: { Authorization: `Bearer ${(await app.anonymous('POST', '/auth/login', { email: 'owner@test.example', password: 'Passw0rd!' })).data.token}` }, body: form });
      return { status: res.status, body: await res.json() };
    };
    const dry = await send('?dryRun=true');
    assert.equal(dry.status, 200, JSON.stringify(dry.body));
    assert.equal(dry.body.data.failed, 1);
    assert.equal((await owner('GET', '/products?search=Imported')).data.length, 0);
    const real = await send('');
    assert.equal(real.body.data.created, 1, JSON.stringify(real.body));
    const found = (await owner('GET', '/products?search=Imported')).data[0];
    assert.equal(found.sellingPricePaise, 6000);
    assert.equal(found.stock, 25);
    const again = await send('');
    assert.equal(again.body.data.updated, 1, 'second import updates instead of duplicating');
  });

  test('staff permissions: a cashier can bill but cannot manage products, staff or settings', async () => {
    const created = await owner('POST', '/staff', { name: 'Cashier One', email: 'cashier@test.example', password: 'Passw0rd!', role: 'cashier' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const login = await app.anonymous('POST', '/auth/login', { email: 'cashier@test.example', password: 'Passw0rd!' });
    const cashier = app.as(login.data.token);
    assert.equal((await cashier('POST', '/orders', { items: [{ productId: ids.chini, quantity: 1 }] })).status, 201);
    assert.equal((await cashier('POST', '/products', { name: 'Nope', sellingPricePaise: 100 })).status, 403);
    assert.equal((await cashier('GET', '/staff')).status, 403);
    assert.equal((await cashier('PATCH', '/settings', { tax: { enabled: true } })).status, 403);
    assert.equal((await cashier('GET', '/dashboard')).status, 403);
    assert.equal((await cashier('POST', `/orders/${ids.voiceOrder}/cancel`, {})).status, 403);

    // The cost price reveals the shop's margin: cashiers can sell the product but never receive it.
    const forCashier = await cashier('GET', `/products/${ids.atta}`);
    assert.equal(forCashier.status, 200);
    assert.ok(forCashier.data.sellingPricePaise > 0);
    assert.equal('purchasePricePaise' in forCashier.data, false);
    for (const path of ['/products?all=true', '/products?limit=5']) {
      const list = await cashier('GET', path);
      assert.ok(list.data.length > 0);
      assert.ok(list.data.every((p) => !('purchasePricePaise' in p)), path);
    }
    assert.equal(typeof (await owner('GET', `/products/${ids.atta}`)).data.purchasePricePaise, 'number');

    // Switching a user off locks them out immediately.
    await owner('PATCH', `/staff/${created.data._id}`, { active: false });
    assert.equal((await cashier('GET', '/orders')).status, 401);
  });

  test('tenant isolation: another shop cannot see or touch this shop’s data', async () => {
    const other = await app.anonymous('POST', '/auth/register', { name: 'Other', email: 'other@test.example', password: 'Passw0rd!', shopName: 'Other Store' });
    const rival = app.as(other.data.token);
    assert.equal((await rival('GET', '/products')).data.length, 0);
    assert.equal((await rival('GET', `/products/${ids.atta}`)).status, 404);
    assert.equal((await rival('GET', `/orders/${ids.voiceOrder}`)).status, 404);
    assert.equal((await rival('POST', '/orders', { items: [{ productId: ids.atta, quantity: 1 }] })).status, 404);
    assert.equal((await rival('GET', '/orders')).data.length, 0);
  });

  test('settings: tax and rounding change the bill; price override can be switched off', async () => {
    const set = await owner('PATCH', '/settings', { tax: { enabled: true, defaultRate: 5, mode: 'exclusive', label: 'GST' }, orders: { roundOffTotal: true } });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    const sale = await owner('POST', '/orders', { items: [{ productId: ids.aloo, quantity: 1 }] }); // 1500 + 5% = 1575 -> 1600
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.data.taxPaise, 75);
    assert.equal(sale.data.totalPaise, 1600);
    assert.equal(sale.data.roundOffPaise, 25);

    await owner('PATCH', '/settings', { orders: { allowPriceOverride: false } });
    const blocked = await owner('POST', '/orders', { items: [{ productId: ids.aloo, quantity: 1, amountPaise: 100 }] });
    assert.equal(blocked.status, 403);
    await owner('PATCH', '/settings', { tax: { enabled: false }, orders: { allowPriceOverride: true, roundOffTotal: false } });
  });

  test('backup and restore round-trip the shop’s data', async () => {
    const backupRes = await owner('GET', '/backup');
    assert.equal(backupRes.status, 200);
    assert.ok(backupRes.data.collections || backupRes.data.version || Object.keys(backupRes.data).length > 0);
    const beforeOrders = (await owner('GET', '/orders?limit=100')).body.meta.total;

    // wipe an order's worth of data by restoring an earlier snapshot after adding more
    const text = await (await fetch(`${app.base}/backup`, { headers: { Authorization: `Bearer ${(await app.anonymous('POST', '/auth/login', { email: 'owner@test.example', password: 'Passw0rd!' })).data.token}` } })).text();
    await owner('POST', '/orders', { items: [{ productId: ids.chini, quantity: 1 }] });
    assert.equal((await owner('GET', '/orders?limit=100')).body.meta.total, beforeOrders + 1);

    const token = (await app.anonymous('POST', '/auth/login', { email: 'owner@test.example', password: 'Passw0rd!' })).data.token;
    const noConfirm = new FormData();
    noConfirm.append('file', new Blob([text], { type: 'application/json' }), 'b.json');
    assert.equal((await fetch(`${app.base}/backup/restore`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: noConfirm })).status, 400, 'restore needs explicit confirmation');

    const form = new FormData();
    form.append('file', new Blob([text], { type: 'application/json' }), 'b.json');
    form.append('confirm', 'RESTORE');
    const res = await fetch(`${app.base}/backup/restore`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
    assert.equal(res.status, 200, await res.text());
    assert.equal((await owner('GET', '/orders?limit=100')).body.meta.total, beforeOrders, 'the order created after the backup is gone');
    assert.equal((await owner('GET', '/products?limit=100')).body.meta.total >= 4, true);
  });
});
