// Fills a database with a realistic demo shop so you can try MeraShop before entering your own data.
//   npm run seed:demo            (uses MONGODB_URI from server/.env)
// Everything goes through the same services the API uses, so stock, ledgers and reports stay consistent.
// DEVELOPMENT ONLY: it refuses to run when NODE_ENV=production.
import bcrypt from 'bcryptjs';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Category, Customer, Supplier, Order, OrderItem, Payment, Product, Setting, Shop, User } from '../src/models/index.js';
import { DEFAULT_CATEGORIES } from '../src/constants/index.js';
import { createOrder } from '../src/services/orderService.js';
import { createPurchase } from '../src/services/purchaseService.js';
import { collectPayment } from '../src/services/customerLedgerService.js';
import mongoose from 'mongoose';

if (env.isProduction) throw new Error('seed:demo is for development only and refuses to run with NODE_ENV=production.');

const EMAIL = 'demo@merashop.local';
const PASSWORD = 'Demo@1234';
const rupees = (n) => Math.round(n * 100);

// name, hindi aliases, category, unit, cost ₹, price ₹, stock
const CATALOGUE = [
  ['Aata (Wheat Flour)', ['आटा', 'atta', 'gehu ka atta'], 'Groceries', 'kg', 38, 45, 120],
  ['Chawal (Basmati Rice)', ['चावल', 'rice', 'chaval'], 'Groceries', 'kg', 70, 89, 90],
  ['Chini (Sugar)', ['चीनी', 'sugar', 'shakkar'], 'Groceries', 'kg', 40, 46, 80],
  ['Namak (Salt)', ['नमक', 'salt'], 'Groceries', 'packet', 16, 20, 60],
  ['Arhar Dal', ['अरहर दाल', 'toor dal', 'tur dal'], 'Groceries', 'kg', 120, 145, 45],
  ['Moong Dal', ['मूंग दाल', 'moong'], 'Groceries', 'kg', 110, 130, 40],
  ['Chana Dal', ['चना दाल', 'chana'], 'Groceries', 'kg', 80, 96, 40],
  ['Sarso Tel (Mustard Oil)', ['सरसों तेल', 'sarson tel', 'mustard oil'], 'Groceries', 'l', 140, 165, 50],
  ['Refined Oil', ['तेल', 'oil', 'refined tel'], 'Groceries', 'l', 120, 138, 60],
  ['Aloo (Potato)', ['आलू', 'aloo', 'potato'], 'Groceries', 'kg', 14, 20, 100],
  ['Pyaaz (Onion)', ['प्याज', 'pyaz', 'onion'], 'Groceries', 'kg', 22, 30, 100],
  ['Tamatar (Tomato)', ['टमाटर', 'tomato'], 'Groceries', 'kg', 18, 28, 40],
  ['Chai Patti (Tea)', ['चायपत्ती', 'chai patti', 'tea'], 'Groceries', 'packet', 90, 110, 45],
  ['Amul Butter 100g', ['मक्खन', 'butter', 'amul butter'], 'Groceries', 'piece', 52, 58, 40],
  ['Biscuit Packet', ['बिस्किट', 'biscuit', 'parle g'], 'Groceries', 'packet', 8, 10, 150],
  ['Maggi Noodles', ['मैगी', 'maggi', 'noodles'], 'Groceries', 'packet', 12, 14, 120],
  ['Surf Excel 1kg', ['सर्फ', 'surf', 'detergent'], 'Household', 'packet', 105, 125, 30],
  ['Vim Dishwash Bar', ['विम', 'vim', 'bartan sabun'], 'Household', 'piece', 8, 10, 70],
  ['Phenyl 1L', ['फिनायल', 'phenyl'], 'Household', 'l', 55, 70, 25],
  ['Matchbox (Dozen)', ['माचिस', 'machis', 'matchbox'], 'Household', 'dozen', 22, 30, 30],
  ['Steel Glass', ['गिलास', 'glass', 'steel glass'], 'Kitchen', 'piece', 30, 45, 40],
  ['Pressure Cooker 3L', ['कुकर', 'cooker', 'pressure cooker'], 'Kitchen', 'piece', 780, 950, 8],
  ['LED Bulb 9W', ['बल्ब', 'bulb', 'led bulb'], 'Electronics', 'piece', 65, 90, 35],
  ['Extension Board', ['एक्सटेंशन', 'extension', 'switch board'], 'Electronics', 'piece', 180, 249, 12],
  ['Toothpaste 100g', ['टूथपेस्ट', 'toothpaste', 'colgate'], 'Personal Care', 'piece', 48, 58, 50],
  ['Bath Soap', ['साबुन', 'soap', 'sabun'], 'Personal Care', 'piece', 26, 33, 80],
  ['Shampoo Sachet', ['शैम्पू', 'shampoo'], 'Personal Care', 'piece', 1.5, 2, 200],
  ['Cotton Rope', ['रस्सी', 'rassi', 'rope'], 'Home Decor', 'meter', 6, 10, 90],
];

const CUSTOMERS = [['Ramesh Sharma', '9876500011'], ['Sunita Devi', '9876500012'], ['Mohd. Irfan', '9876500013'], ['Kavita Verma', '9876500014'], ['Anil Gupta', '9876500015'], ['Pooja Singh', '9876500016']];

// small deterministic random so reruns look alike
let seed = 42;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = (list) => list[Math.floor(rand() * list.length)];

await connectDb();
console.log(`Seeding database "${mongoose.connection.db.databaseName}"…`);
if (await User.exists({ email: EMAIL })) {
  console.log(`The demo shop already exists (${EMAIL}). Nothing to do. Sign in with the password shown below.`);
  console.log(`  email: ${EMAIL}\n  password: ${PASSWORD}`);
  await mongoose.disconnect();
  process.exit(0);
}

const shop = await Shop.create({ name: 'Demo Kirana Store', address: '12, Main Market, Lucknow, Uttar Pradesh 226001', phone: '9876543210' });
const owner = await User.create({ shop: shop._id, name: 'Demo Owner', email: EMAIL, phone: '9876543210', passwordHash: await bcrypt.hash(PASSWORD, 12), role: 'owner' });
shop.owner = owner._id;
await shop.save();
await Setting.create({ shop: shop._id });
const categories = await Category.create(DEFAULT_CATEGORIES.map((name) => ({ shop: shop._id, name })), { ordered: true });
const categoryByName = new Map(categories.map((c) => [c.name, c]));
const actor = { shop: shop._id, id: owner._id, name: owner.name, ip: 'seed' };

// Products arrive through a purchase so stock, cost and the inventory ledger are all genuine.
const products = [];
for (const [name, aliases, cat, unit, cost, price, stock] of CATALOGUE) {
  const category = categoryByName.get(cat);
  products.push(await Product.create({
    shop: shop._id, name, aliases, category: category._id, categoryName: category.name, unit,
    purchasePricePaise: rupees(cost), sellingPricePaise: rupees(price), stockMilli: 0, minStockMilli: unit === 'piece' ? 8000 : 10000,
  }));
}
const supplier = await Supplier.create({ shop: shop._id, name: 'Gupta Wholesale', phone: '9811100001' });
await createPurchase(actor, {
  supplierId: supplier._id, supplierInvoice: 'GW-2041', date: new Date(Date.now() - 31 * 86400000),
  items: products.map((p, i) => ({ productId: p._id, quantity: Math.ceil(CATALOGUE[i][6] * 1.6), unitCostPaise: p.purchasePricePaise })),
  paidPaise: products.reduce((n, p, i) => n + Math.round(p.purchasePricePaise * Math.ceil(CATALOGUE[i][6] * 1.6)), 0), paymentMethod: 'cash',
});

const customers = await Customer.create(CUSTOMERS.map(([name, phone]) => ({ shop: shop._id, name, phone })));

// ~70 orders spread over the last 30 days, mostly cash/UPI, some on credit.
let created = 0;
const DAYS = Math.min(30, Math.max(1, Number(process.env.SEED_DAYS) || 30)); // SEED_DAYS=7 makes a quick, smaller demo
for (let day = DAYS - 1; day >= 0; day -= 1) {
  const perDay = 1 + Math.floor(rand() * 4) + (day % 7 === 0 ? 2 : 0);
  for (let n = 0; n < perDay; n += 1) {
    const when = new Date(Date.now() - day * 86400000 - Math.floor(rand() * 10) * 3600000);
    const lines = new Map();
    for (let i = 0; i < 1 + Math.floor(rand() * 4); i += 1) {
      const p = pick(products);
      const decimal = ['kg', 'l', 'meter'].includes(p.unit);
      lines.set(String(p._id), { productId: p._id, quantity: decimal ? Math.round((0.5 + rand() * 4) * 2) / 2 : 1 + Math.floor(rand() * 3) });
    }
    const onCredit = rand() < 0.18;
    const customer = onCredit || rand() < 0.3 ? pick(customers) : null;
    try {
      const { order } = await createOrder(actor, {
        items: [...lines.values()], source: rand() < 0.4 ? 'voice' : 'manual', customerId: customer?._id,
        paymentMethod: onCredit ? 'credit' : pick(['cash', 'cash', 'upi', 'card']),
      });
      await Order.updateOne({ _id: order._id }, { orderedAt: when, completedAt: when });
      await OrderItem.updateMany({ order: order._id }, { orderedAt: when });
      await Payment.updateMany({ order: order._id }, { paidAt: when });
      created += 1;
    } catch (error) {
      if (error.status !== 409 && error.status !== 400) throw error; // ran out of stock for this random pick: skip it
    }
  }
}

// Collect part of what some customers owe.
for (const c of await Customer.find({ shop: shop._id, balancePaise: { $gt: 0 } }).limit(2)) {
  await collectPayment(actor, c._id, { amountPaise: Math.floor(c.balancePaise / 2), method: 'upi', note: 'Part payment' });
}

// Recent expenses.
const { Expense } = await import('../src/models/index.js');
await Expense.create([
  { shop: shop._id, title: 'Shop rent', category: 'Shop Rent', amountPaise: rupees(12000), date: new Date(Date.now() - 12 * 86400000), createdBy: owner._id },
  { shop: shop._id, title: 'Electricity bill', category: 'Electricity', amountPaise: rupees(2150), date: new Date(Date.now() - 6 * 86400000), createdBy: owner._id },
  { shop: shop._id, title: 'Helper salary', category: 'Staff Salary', amountPaise: rupees(7000), date: new Date(Date.now() - 3 * 86400000), createdBy: owner._id },
]);

console.log(`Demo shop ready: ${products.length} products, ${customers.length} customers, ${created} orders.`);
console.log(`  email:    ${EMAIL}\n  password: ${PASSWORD}`);
console.log('Sign in at http://localhost:5173 and try a voice order such as: "आटा 5 किलो 225 रुपये, चीनी 2 किलो".');
await mongoose.disconnect();
