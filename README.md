# MeraShop

Retail shop management built with React, Vite, Express and MongoDB. The frontend and API have separate environment files and run as separate apps.

## Included modules

- Owner sign-up and sign-in with hashed passwords and JWT sessions
- Shop profile and invoice settings
- Product catalogue with search, SKU, category, pricing, units and low stock thresholds
- Point of sale with editable cart, manual product search, Hindi browser speech input, review before save, and printable invoices
- Sales history, payment status, cancellation and inventory restoration
- Inventory movement history and stock adjustments
- Supplier and customer records, including customer credit balances
- Purchases that increase product stock
- Expense tracking
- Sales, gross profit, expenses, inventory valuation, low-stock alerts and CSV exports

Dashboard figures and records are loaded from MongoDB. No sample shop data is inserted automatically.

## Requirements

- Node.js 20 or newer
- Docker Desktop (recommended for local MongoDB)

MongoDB must run as a replica set because order and purchase workflows use MongoDB transactions. The included Compose file configures a local single-node replica set.

## Setup

From this directory:

```powershell
docker compose up -d
npm install
npm install --prefix client
npm install --prefix server
```

Review `server/.env` and use a unique, long random `JWT_SECRET` before storing real shop data. The default local MongoDB connection expects the Compose replica set at `127.0.0.1:27017`. `client/.env` contains only the public API URL; never put server secrets in it.

## Run

```powershell
npm run dev
```

Open <http://localhost:5173>. Create the first owner and shop from the sign-up screen. The API runs at <http://localhost:5000>; check its status at `/api/health`.

For production, build the frontend with `npm run build`, serve `client/dist` through a web server, and run the API with `npm start`. Set `CLIENT_URL`, `MONGODB_URI`, `PORT`, and a strong `JWT_SECRET` for the deployment environment.

## API outline

All routes other than `/api/health` and `/api/auth/{register,login}` require `Authorization: Bearer <token>`.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Shop | `GET /api/settings`, `PATCH /api/settings` |
| Dashboard and reports | `GET /api/dashboard`, `GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD` |
| Products | `GET/POST /api/products`, `PATCH/DELETE /api/products/:id` |
| Sales | `GET/POST /api/orders`, `POST /api/orders/:id/cancel` |
| Inventory | `GET /api/inventory`, `POST /api/inventory/adjust` |
| Customers | `GET/POST /api/customers`, `PATCH /api/customers/:id`, `POST /api/customers/:id/payments` |
| Suppliers | `GET/POST /api/suppliers`, `PATCH /api/suppliers/:id` |
| Purchases | `GET/POST /api/purchases` |
| Expenses | `GET/POST /api/expenses`, `DELETE /api/expenses/:id` |

Money values in write requests use rupees. Stored monetary values use integer paise. Product stock is changed through opening stock, sales, purchases or the inventory adjustment endpoint so each movement has a corresponding history record.
