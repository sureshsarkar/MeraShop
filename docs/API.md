# MeraShop API

Base URL: `/api` (for example `http://localhost:5000/api`). JSON in, JSON out.

## Conventions

* **Auth**: `Authorization: Bearer <token>` on every route except the public ones. Tokens come from `/auth/login` or `/auth/register` and stop working after a password change.
* **Envelope**: success → `{ "success": true, "data": …, "meta": … }`; failure → `{ "success": false, "message": "…", "errors": [{ "path", "message" }] }` with a matching HTTP status (400 validation, 401 not signed in, 403 no permission, 404 not found, 409 conflicts such as not enough stock, 429 rate limited).
* **Money** is always integer **paise** (₹1 = 100) and the field names end in `Paise`. **Quantities** are decimals on the wire (`2.5`) and integer thousandths in the database.
* **Pagination**: `?page=1&limit=20` (max 100). `meta` = `{ page, limit, total, pages }`.
* **Dates**: ISO strings. Range filters `from` / `to` are `YYYY-MM-DD` in the shop’s time zone and `to` is inclusive.
* **Idempotency**: `POST /orders` accepts `clientRequestId`; sending the same id again returns the original order (`200`, `duplicate: true`) and does not deduct stock twice.
* Every record belongs to one shop; a user can only ever see their own shop’s data.

Permissions: `manage_products`, `create_orders`, `cancel_orders`, `view_reports`, `manage_inventory`, `manage_expenses`, `manage_customers`, `manage_purchases`, `manage_staff`, `manage_settings`.

| Role | Permissions |
| --- | --- |
| owner | all |
| manager | all except `manage_staff`, `manage_settings` |
| cashier | `create_orders`, `manage_customers` |
| inventory_manager | `manage_products`, `manage_inventory`, `manage_purchases` |

## Auth

| Method & path | Notes |
| --- | --- |
| `POST /auth/register` | `{ name, email, password, shopName, phone? }` → creates the shop, owner and default categories. Disabled when `ALLOW_REGISTRATION=false`. |
| `POST /auth/login` | `{ email, password }` → `{ token, user, shop, settings }` |
| `POST /auth/logout` | Records the sign-out in the activity log. |
| `GET /auth/me` | Current user, shop and settings. |
| `PATCH /auth/me` | `{ name, phone }` |
| `POST /auth/change-password` | `{ currentPassword, newPassword }` → new token; other devices are signed out. |
| `POST /auth/forgot-password` | `{ email }` → always the same message. In development without SMTP the reset link is also returned as `devResetLink`. |
| `POST /auth/reset-password` | `{ token, password }` |

Passwords: at least 8 characters with a letter and a number.

## Shop, settings, staff, backup

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /shop`, `PATCH /shop` | – / `manage_settings` | name, address, phone, email, gstin, timezone |
| `POST /shop/logo` | `manage_settings` | multipart field `image` (PNG / JPG / WebP, verified by content) |
| `GET /settings`, `PATCH /settings` | – / `manage_settings` | sections: `invoice`, `tax`, `language`, `stock`, `orders`, `notifications` |
| `GET /staff`, `POST /staff`, `PATCH /staff/:id`, `POST /staff/:id/password` | `manage_staff` | roles other than owner |
| `GET /staff/roles` | – | role → permissions |
| `GET /audit-logs` | `manage_staff` or `manage_settings` | activity log |
| `GET /backup` | `manage_settings` | JSON backup of the shop’s data (staff accounts excluded) |
| `POST /backup/restore` | `manage_settings` | multipart `file` + `confirm=RESTORE`; **replaces** the shop’s data in one transaction |

## Catalogue

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /categories` · `POST` · `PATCH /:id` · `DELETE /:id` | `manage_products` to change | `{ name, parentId? }`; a subcategory is a category with a parent |
| `GET /products` | – | `search, category, status, stock=low|out|in, sort, page, limit`; `all=true` returns the whole active catalogue (billing screen) |
| `GET /products/lookup?code=` | – | by barcode or SKU |
| `GET /products/:id` | – | with last 20 stock movements and 30-day sales |
| `POST /products`, `PATCH /products/:id`, `DELETE /products/:id` | `manage_products` | `{ name, aliases[], sku, barcode, categoryId, subcategoryId, unit, purchasePricePaise, sellingPricePaise, taxRate, stock (opening, create only), minStock, status, … }`. Whole-number units (Piece, Packet, Box, Bundle) reject fractions. Delete is a soft delete: old bills keep their data. |
| `POST /products/:id/image` | `manage_products` | multipart `image` |
| `POST /products/bulk` | `manage_products` | `{ ids[], action: delete|activate|deactivate|set_category|set_min_stock, categoryId?, minStock? }` |
| `GET /products/export?format=xlsx|csv` | `manage_products` or `manage_inventory` | |
| `GET /products/import-template` | `manage_products` | |
| `POST /products/import?dryRun=true` | `manage_products` | multipart `file` (.xlsx / .csv); rows with an existing SKU or barcode update that product. `dryRun=true` validates only. |

Units: `kg, gm, l, ml, piece, packet, box, dozen, bundle, meter`.

## Inventory

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /inventory/summary` | inventory / reports | counts and stock value |
| `GET /inventory/transactions` | inventory / reports | `product, type, from, to` |
| `POST /inventory/adjust` | `manage_inventory` | `{ productId, type: stock_in|stock_out|adjustment|damaged|wasted, quantity, reason }`. For `adjustment`, `quantity` is the **counted** quantity. `reason` is required for adjustment / damaged / wasted. Stock cannot go below zero (409) unless the shop allows it. |

## Orders

`POST /orders` (`create_orders`)

```json
{
  "clientRequestId": "uuid",
  "status": "completed",          // or "pending" (held; stock untouched)
  "source": "voice",              // or "manual"
  "customerId": "…", "customerName": "Ramesh", "customerPhone": "98…",
  "items": [
    { "productId": "…", "quantity": 5, "amountPaise": 44500 },   // amountPaise = what this whole line costs (voice orders)
    { "productId": "…", "quantity": 2 }                          // no price → catalogue price
  ],
  "discountPaise": 0, "paidPaise": 56000, "paymentMethod": "cash", "notes": ""
}
```

Item prices are snapshotted. Changing a price away from the catalogue needs *Allow changing prices* in settings (403 otherwise). If `paidPaise` is less than the total the rest is **udhaar** and a customer is required. Response: the full order with `items`.

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /orders` | `create_orders` / `cancel_orders` / `view_reports` | `search, status, paymentStatus, source, customer, product, from, to, sort` |
| `GET /orders/:id` | same | order + items + returns |
| `PUT /orders/:id` | `create_orders` | replace the items of a **pending** order |
| `PATCH /orders/:id` | `create_orders` | customer name / phone / notes / payment method |
| `POST /orders/:id/complete` | `create_orders` | finish a pending order: deducts stock once, takes payment |
| `POST /orders/:id/cancel` | `cancel_orders` | `{ reason }` restores stock, refunds or removes udhaar |
| `POST /orders/:id/returns` | `cancel_orders` | `{ items: [{ orderItemId, quantity, resalable, reason }], reason, refundMethod }`. `resalable:false` (damaged) is **not** added back to stock. |
| `GET /returns` | `cancel_orders` / `view_reports` | |

Statuses: `completed, pending, cancelled, returned, partially_returned`. Payment status: `paid, partial, unpaid, refunded`.

## Customers & udhaar

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /customers` · `POST` · `GET /:id` · `PATCH /:id` · `DELETE /:id` | `manage_customers` (list/get/create also `create_orders`) | `{ name, phone, address, notes, openingBalancePaise? }` |
| `GET /customers/:id/ledger` · `/orders` · `/payments` | `manage_customers` | khata entries are signed: `+` customer owes more, `−` less |
| `POST /customers/:id/payments` | `manage_customers` | `{ amountPaise, method, note }` collected against the oldest unpaid bills first; more than owed → 409 |
| `GET /udhaar`, `GET /udhaar/collections` | `manage_customers` or `view_reports` | overview and collection history |

## Purchasing & expenses

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET/POST /suppliers`, `GET/PATCH/DELETE /suppliers/:id` | `manage_purchases` | |
| `GET /purchases`, `GET /purchases/:id` | `manage_purchases` / `view_reports` | |
| `POST /purchases` | `manage_purchases` | `{ supplierId?, supplierName?, supplierInvoice?, date?, items: [{ productId, quantity, unitCostPaise }], paidPaise, paymentMethod, notes }` — adds stock; an unpaid part needs a supplier |
| `POST /purchases/:id/payments` | `manage_purchases` | `{ amountPaise, method }` |
| `POST /purchases/:id/cancel` | `manage_purchases` | takes the stock back out (409 if it was already sold) |
| `GET/POST /expenses`, `PATCH/DELETE /expenses/:id` | `manage_expenses` | `{ title, category, amountPaise, date, paymentMethod, notes }` |

## Dashboard, reports, notifications

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /dashboard` | `view_reports` | stats, charts (daily / weekly / monthly / yearly), comparisons, recent orders, top products, low stock, category sales |
| `GET /reports` | `view_reports` | list of report types |
| `GET /reports/:type` | `view_reports` | `type`: `sales, products, categories, purchases, expenses, inventory, profit, customers, purchase-vs-sales, udhaar, analytics`; query `range=today|yesterday|last7|last30|this_month|last_month|this_year|this_fy|custom`, `from`, `to`, `view=top|least` (products) |
| `GET /reports/:type/export?format=xlsx|csv` | `view_reports` | same query |
| `GET /notifications`, `GET /notifications/unread-count` | any | |
| `POST /notifications/:id/read`, `POST /notifications/read-all`, `DELETE /notifications/read` | any | |

## Voice

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /voice/config` | `create_orders` | `{ serverSpeechAvailable }` |
| `POST /voice/transcribe` | `create_orders` | multipart `audio` (+ `language`) → `{ text }` through the configured speech-to-text service. Recognised text is only ever *proposed* to the user; the order is created by `POST /orders`. |

The speech **parser** (turning “आटा 5 किलो 445 रुपये…” into bill lines) runs in the browser (`client/src/lib/voice`) so it works against the live catalogue without a round trip.

## Health

`GET /api/health` → `200 { status: "ok" }` when the database is connected, `503` otherwise.
