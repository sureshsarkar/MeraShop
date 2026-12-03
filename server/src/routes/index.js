import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, requirePermission as can } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { uploadAudio, uploadBackup, uploadImage, uploadSheet, verifyImage } from '../middleware/upload.js';
import * as v from '../validators/index.js';
import * as auth from '../controllers/auth.js';
import * as shop from '../controllers/shop.js';
import * as catalog from '../controllers/catalog.js';
import * as sales from '../controllers/sales.js';
import * as buying from '../controllers/purchasing.js';
import * as insights from '../controllers/insights.js';

const router = Router();
const { idParams } = v;
const limiter = (windowMs, limit, message) => rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, message: { success: false, message } });

// ---- public --------------------------------------------------------------------------------------------------------
const authLimiter = limiter(15 * 60 * 1000, 30, 'Too many attempts. Please wait a few minutes and try again.');
router.post('/auth/register', authLimiter, validate({ body: v.registerBody }), auth.register);
router.post('/auth/login', authLimiter, validate({ body: v.loginBody }), auth.login);
router.post('/auth/forgot-password', authLimiter, validate({ body: v.forgotBody }), auth.forgotPassword);
router.post('/auth/reset-password', authLimiter, validate({ body: v.resetBody }), auth.resetPassword);

// ---- everything below needs a signed-in user -----------------------------------------------------------------------
router.use(limiter(60 * 1000, 600, 'Too many requests. Please slow down.'));
router.use(authenticate);

router.get('/auth/me', auth.me);
router.post('/auth/logout', auth.logout);
router.patch('/auth/me', validate({ body: v.profileBody }), auth.updateProfile);
router.post('/auth/change-password', validate({ body: v.changePasswordBody }), auth.changePassword);

// shop, settings, staff, audit, backup
router.get('/shop', shop.getShop);
router.patch('/shop', can('manage_settings'), validate({ body: v.shopBody }), shop.updateShop);
router.post('/shop/logo', can('manage_settings'), uploadImage, verifyImage, shop.uploadLogo);
router.get('/settings', shop.getSettingsHandler);
router.patch('/settings', can('manage_settings'), validate({ body: v.settingsBody }), shop.updateSettings);
router.get('/staff', can('manage_staff'), shop.listStaff);
router.get('/staff/roles', shop.rolesInfo);
router.post('/staff', can('manage_staff'), validate({ body: v.staffBody }), shop.createStaff);
router.patch('/staff/:id', can('manage_staff'), validate({ params: idParams, body: v.staffUpdateBody }), shop.updateStaff);
router.post('/staff/:id/password', can('manage_staff'), validate({ params: idParams, body: v.staffPasswordBody }), shop.resetStaffPassword);
router.get('/audit-logs', can('manage_staff', 'manage_settings'), validate({ query: v.auditQuery }), shop.listAudit);
router.get('/backup', can('manage_settings'), shop.downloadBackup);
router.post('/backup/restore', can('manage_settings'), uploadBackup, shop.restoreHandler);

// dashboard, reports, notifications
router.get('/dashboard', can('view_reports'), insights.dashboard);
router.get('/reports', can('view_reports'), insights.reportTypes);
router.get('/reports/:type', can('view_reports'), validate({ query: v.reportQuery }), insights.report);
router.get('/reports/:type/export', can('view_reports'), validate({ query: v.reportQuery }), insights.exportReport);
router.get('/notifications', validate({ query: v.notificationQuery }), insights.listNotifications);
router.get('/notifications/unread-count', insights.unreadCount);
router.post('/notifications/read-all', insights.markAllRead);
router.delete('/notifications/read', insights.clearRead);
router.post('/notifications/:id/read', validate({ params: idParams }), insights.markRead);

// categories & products
router.get('/categories', catalog.listCategories);
router.post('/categories', can('manage_products'), validate({ body: v.categoryBody }), catalog.createCategory);
router.patch('/categories/:id', can('manage_products'), validate({ params: idParams, body: v.categoryBody }), catalog.updateCategory);
router.delete('/categories/:id', can('manage_products'), validate({ params: idParams }), catalog.deleteCategory);

router.get('/products', validate({ query: v.productQuery }), catalog.listProducts);
router.get('/products/lookup', catalog.lookupProduct);
router.get('/products/export', can('manage_products', 'manage_inventory'), validate({ query: v.productQuery }), catalog.exportProducts);
router.get('/products/import-template', can('manage_products'), catalog.productTemplate);
router.post('/products/import', can('manage_products'), uploadSheet, catalog.importProductsHandler);
router.post('/products/bulk', can('manage_products'), validate({ body: v.productBulkBody }), catalog.bulkProducts);
router.post('/products', can('manage_products'), validate({ body: v.productBody }), catalog.createProduct);
router.get('/products/:id', validate({ params: idParams }), catalog.getProduct);
router.patch('/products/:id', can('manage_products'), validate({ params: idParams, body: v.productBody }), catalog.updateProduct);
router.delete('/products/:id', can('manage_products'), validate({ params: idParams }), catalog.deleteProduct);
router.post('/products/:id/image', can('manage_products'), validate({ params: idParams }), uploadImage, verifyImage, catalog.uploadProductImage);

// inventory
router.get('/inventory/transactions', can('manage_inventory', 'manage_products', 'view_reports'), validate({ query: v.inventoryQuery }), catalog.listInventory);
router.get('/inventory/summary', can('manage_inventory', 'manage_products', 'view_reports'), catalog.inventorySummary);
router.post('/inventory/adjust', can('manage_inventory'), validate({ body: v.adjustBody }), catalog.adjustStock);

// orders, returns
router.get('/orders', can('create_orders', 'cancel_orders', 'view_reports'), validate({ query: v.orderQuery }), sales.listOrders);
router.post('/orders', can('create_orders'), validate({ body: v.orderBody }), sales.createOrderHandler);
router.get('/returns', can('cancel_orders', 'view_reports'), validate({ query: v.pageQuery }), sales.listReturns);
router.get('/orders/:id', can('create_orders', 'cancel_orders', 'view_reports'), validate({ params: idParams }), sales.getOrder);
router.put('/orders/:id', can('create_orders'), validate({ params: idParams, body: v.orderUpdateBody }), sales.updateOrderHandler);
router.patch('/orders/:id', can('create_orders'), validate({ params: idParams, body: v.orderDetailsBody }), sales.updateOrderDetailsHandler);
router.post('/orders/:id/complete', can('create_orders'), validate({ params: idParams, body: v.orderCompleteBody }), sales.completeOrderHandler);
router.post('/orders/:id/cancel', can('cancel_orders'), validate({ params: idParams, body: v.cancelBody }), sales.cancelOrderHandler);
router.post('/orders/:id/returns', can('cancel_orders'), validate({ params: idParams, body: v.returnBody }), sales.returnOrderHandler);

// customers & udhaar
router.get('/customers', can('manage_customers', 'create_orders'), validate({ query: v.customerQuery }), sales.listCustomers);
router.post('/customers', can('manage_customers', 'create_orders'), validate({ body: v.customerBody }), sales.createCustomer);
router.get('/customers/:id', can('manage_customers', 'create_orders'), validate({ params: idParams }), sales.getCustomer);
router.patch('/customers/:id', can('manage_customers'), validate({ params: idParams, body: v.customerBody }), sales.updateCustomer);
router.delete('/customers/:id', can('manage_customers'), validate({ params: idParams }), sales.deleteCustomer);
router.get('/customers/:id/ledger', can('manage_customers'), validate({ params: idParams, query: v.pageQuery }), sales.customerLedger);
router.get('/customers/:id/orders', can('manage_customers'), validate({ params: idParams, query: v.pageQuery }), sales.customerOrders);
router.get('/customers/:id/payments', can('manage_customers'), validate({ params: idParams, query: v.pageQuery }), sales.customerPayments);
router.post('/customers/:id/payments', can('manage_customers'), validate({ params: idParams, body: v.collectBody }), sales.collectCustomerPayment);
router.get('/udhaar', can('manage_customers', 'view_reports'), validate({ query: v.simpleSearch }), sales.udhaarOverview);
router.get('/udhaar/collections', can('manage_customers', 'view_reports'), validate({ query: v.pageQuery }), sales.collectionHistory);

// suppliers, purchases, expenses
router.get('/suppliers', can('manage_purchases', 'manage_products'), validate({ query: v.simpleSearch }), buying.listSuppliers);
router.post('/suppliers', can('manage_purchases'), validate({ body: v.supplierBody }), buying.createSupplier);
router.get('/suppliers/:id', can('manage_purchases', 'manage_products'), validate({ params: idParams }), buying.getSupplier);
router.patch('/suppliers/:id', can('manage_purchases'), validate({ params: idParams, body: v.supplierBody }), buying.updateSupplier);
router.delete('/suppliers/:id', can('manage_purchases'), validate({ params: idParams }), buying.deleteSupplier);
router.get('/purchases', can('manage_purchases', 'view_reports'), validate({ query: v.purchaseQuery }), buying.listPurchases);
router.post('/purchases', can('manage_purchases'), validate({ body: v.purchaseBody }), buying.createPurchaseHandler);
router.get('/purchases/:id', can('manage_purchases', 'view_reports'), validate({ params: idParams }), buying.getPurchase);
router.post('/purchases/:id/payments', can('manage_purchases'), validate({ params: idParams, body: v.purchasePaymentBody }), buying.payPurchase);
router.post('/purchases/:id/cancel', can('manage_purchases'), validate({ params: idParams, body: v.cancelBody }), buying.cancelPurchaseHandler);
router.get('/expenses', can('manage_expenses', 'view_reports'), validate({ query: v.expenseQuery }), buying.listExpenses);
router.post('/expenses', can('manage_expenses'), validate({ body: v.expenseBody }), buying.createExpense);
router.patch('/expenses/:id', can('manage_expenses'), validate({ params: idParams, body: v.expenseBody.partial() }), buying.updateExpense);
router.delete('/expenses/:id', can('manage_expenses'), validate({ params: idParams }), buying.deleteExpense);

// voice
router.get('/voice/config', can('create_orders'), shop.voiceConfig);
router.post('/voice/transcribe', can('create_orders'), limiter(60 * 1000, 30, 'Too many recordings. Please wait a moment.'), uploadAudio, shop.transcribe);

export default router;
