# MeraShop

**Your Shop. Your Business. One Smart Solution.**

MeraShop is a retail shop management and inventory system for market retailers (kirana, general and household stores). The shopkeeper can **speak an order in Hindi, English or Hinglish**, review it, and confirm. The bill is printed and stock is updated automatically.

> “आटा 5 किलो 445 रुपये, आलू 3 किलो 40 रुपये, एक पैकेट चीनी 75 रुपये” → three bill lines, total **₹560**.

Built with React + Vite + Tailwind (client) and Express + MongoDB (server).

## What is in the box

| Area | What it does |
| --- | --- |
| **Voice order** | Web Speech API (Chrome / Edge) with an editable “what I heard” box, an optional server-side speech-to-text fallback, fuzzy product matching (Hindi, Hinglish, English), unknown-product detection, quantity/unit conversion, and “remove / change” commands by voice. Nothing is saved until you confirm. |
| **Billing** | Manual search or barcode, discounts, GST (exclusive / inclusive), round-off, cash / UPI / card / udhaar, hold & resume, A4 and thermal (58 / 80 mm) invoices, print, PDF, share. |
| **Orders** | Search and filter, edit details, cancel (stock restored), partial / full returns (damaged goods are not restocked). |
| **Inventory** | Live stock, stock in / out / count / damaged / wasted, full history, stock value, low and out-of-stock alerts. Stock never goes below zero unless you switch that on. |
| **Products** | All fields, units (Kg, Gm, L, ML, Piece, Packet, Box, Dozen, Bundle, Meter), decimals where they make sense, images, Hindi aliases for voice, bulk actions, Excel / CSV import and export. |
| **Purchases & suppliers** | Stock in from suppliers, part payments, amounts you owe, cancel. |
| **Customers & udhaar** | Customer ledger (khata), credit sales, collections applied to the oldest bills first. |
| **Expenses** | Rent, electricity, transport, salary, maintenance, packaging, other. |
| **Reports** | Sales, profit, products, categories, purchases, purchase-vs-sales, expenses, inventory, customers, udhaar, business overview. Excel / CSV export and print / PDF. Revenue, gross profit and net profit are shown separately and defined on the page. |
| **Staff** | Owner, Manager, Cashier, Inventory Manager with permission checks on the server, plus an activity log. |
| **Settings** | Shop profile and logo, invoice, tax, order and stock rules, language, alerts, backup and restore. |

All money is stored as **integer paise** and quantities as integer thousandths, so totals never drift. Dashboard and reports are computed from real orders, purchases and expenses; nothing is hard-coded.

## Quick start

You need **Node.js 20+** and **MongoDB running as a replica set** (orders, purchases and returns use transactions).

```powershell
# 1. install everything
npm install
npm --prefix server install
npm --prefix client install

# 2. configure the server
copy server\.env.example server\.env
#   then edit server\.env: set MONGODB_URI and a long random JWT_SECRET

# 3. run client and server together
npm run dev
```

Open http://localhost:5173, choose **Create your shop**, add a few products, and press **New Order**.

### Getting MongoDB

* **MongoDB Atlas** (free tier works): paste its connection string into `MONGODB_URI`. Atlas is already a replica set.
* **Docker Desktop**: `docker compose up -d` starts a single-node replica set on `localhost:27017`; the default `MONGODB_URI` in `.env.example` points at it.
* A plain standalone `mongod` is refused at start-up. For throw-away development only you can set `ALLOW_STANDALONE_MONGO=true`; orders are then **not** atomic.

Generate a secret with:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Try it with demo data (development only)

```powershell
npm --prefix server run seed:demo
```

Creates *Demo Kirana Store* (about 28 products with Hindi names, customers, a month of orders and expenses). Sign in as `demo@merashop.local` with password `Demo@1234`. The script refuses to run when `NODE_ENV=production`.

## Voice ordering

1. Tap the microphone and speak the order. Tap again to stop.
2. The recognised text appears in an editable box. Fix it if needed, then press **Add to bill**.
3. Every line is checked: unknown products, ambiguous matches, unit mismatches, missing quantities, whole-unit rules and stock. Red lines must be fixed; yellow lines need a tap on “This is correct”.
4. Press **Confirm order**. Only now is anything saved and stock reduced.

How prices are read: a price on its own is the **line total** (“आटा 5 किलो 445 रुपये” is ₹445 for the 5 kg). A rate marker makes it per unit (“89 रुपये किलो”, “rate 89”, “at 89 per kg”). Without a price, the catalogue price is used.

Voice commands on an existing bill: “आलू हटाओ” / “remove sugar”, “आटा 8 किलो करो”, “चीनी 50 रुपये करो”.

**Browser support.** Web Speech works in Chrome, Edge and most Android browsers. In browsers without it (for example Firefox) the microphone records audio and sends it to your own speech-to-text service if you configure one (`STT_API_URL`, `STT_API_KEY`, any OpenAI-compatible `/audio/transcriptions` endpoint); otherwise the shopkeeper types the order into the same box. Recognition accuracy is up to the speech engine; the parser and the review step are there so a mis-heard word never silently becomes a wrong bill.

## Configuration

Server settings live in `server/.env` (see `server/.env.example`, every variable is explained there). Client settings live in `client/.env` (`client/.env.example`) and are public values only.

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB replica set connection string. |
| `JWT_SECRET` | Required in production; at least 24 random characters. |
| `ALLOW_REGISTRATION` | Set to `false` after creating your shop so strangers cannot sign up. |
| `CLIENT_URL` | Browser origin(s) allowed to call the API. |
| `SERVE_CLIENT` | `true` makes the API also serve the built React app (single-server deployment). |
| `SMTP_*` | Email for password reset. Without it, the reset link is printed in the server console (and returned in development). |
| `STT_API_URL`, `STT_API_KEY`, `STT_MODEL` | Optional server-side speech recognition. |

## Production

```powershell
npm --prefix client run build        # builds client\dist
# in server\.env:  NODE_ENV=production  SERVE_CLIENT=true  JWT_SECRET=<random>  MONGODB_URI=<your cluster>
npm start                            # one process serves the API and the app
```

Put it behind HTTPS (nginx, Caddy, a hosting platform) and set `TRUST_PROXY` to the number of proxies in front. The server uses Helmet, rate limiting on sign-in and recordings, request validation (Zod), NoSQL-operator stripping, bcrypt password hashes, JWTs that are invalidated on password change, and magic-byte checks on uploaded images. Back up with **Settings → Backup** or `mongodump`.

## Tests

```powershell
npm --prefix server test                 # unit tests (money, quantities, time zones)
npm --prefix client test                 # voice parser tests (Hindi / Hinglish / English)
npm --prefix server run test:integration # full API flows against a real MongoDB replica set
```

The integration tests create a throw-away database named `merashop_test_<random>` on the server given by `MONGODB_URI_TEST` (or `MONGODB_URI` from `server/.env` with the database name swapped), and empty it afterwards. They never touch any other database. `node server/scripts/cleanup-test-dbs.js` empties any that a crashed run left behind.

## Project layout

```
client/   React app: pages/ (one folder or file per module), components/, lib/ (api, format, pricing, voice/), store/ (Redux Toolkit)
server/   Express API: routes/, controllers/, services/ (business rules), models/, validators/, middleware/, utils/, scripts/, test/
docs/     API.md (every endpoint), BUSINESS_RULES.md (how stock, money and reports are calculated)
```

See [docs/API.md](docs/API.md) and [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md).

## Known limits

* The interface is English; navigation and the main shopkeeper actions have a Hindi translation (Settings → Language). Product names are always shown exactly as typed.
* Report PDFs use the browser’s Print → Save as PDF; Excel and CSV are generated by the server. Invoices have a real PDF download.
* Voice numbers are understood up to the hundreds, plus “hazaar / lakh” multipliers and common fractions (आधा, डेढ़, ढाई, सवा, साढ़े, पौने). Very unusual phrasing falls back to the review step rather than guessing.
* There is no offline mode: the app needs the server to save an order.
