# 🧵 StitchBill — Clothing Store Billing PWA

An offline-first **Progressive Web App** for clothing stores, styled after Microsoft Fluent Design
(Segoe UI, Fluent blue, left rail + mobile bottom nav, subtle elevation & motion). Includes billing/POS,
inventory, UPI payments, sales reports, customers and a loyalty-points program — and a **Neon
(Postgres) cloud database** with an automatic offline→online sync bridge.

![tech](https://img.shields.io/badge/React-18-blue) ![pwa](https://img.shields.io/badge/PWA-offline--first-0078d4) ![db](https://img.shields.io/badge/Neon-Postgres-00e59d)

## Offline → online sync flow (answers "does this work in a PWA?")

**Yes.** This is the exact architecture used by apps like Microsoft To Do and most POS systems:

```
Add sale (no internet)
        │
        ▼
┌─────────────────────────────┐     online?      ┌──────────────────────────────────┐
│  Local IndexedDB (Dexie)    │ ─────────────────▶│  Write-through sync queue        │
│  = source of truth offline  │   every write     │  (persisted in localStorage)     │
│  Bills, stock, loyalty all  │   enqueued        └───────────────┬──────────────────┘
│  work with zero internet    │                                  │ flushed automatically
└─────────────────────────────┘                                  ▼ (600 ms debounce + on
                                                                │  'online' event + 10s loop)
                                                        ┌──────────────────┐
                                                        │  Neon Postgres   │
                                                        │  (cloud / source │
                                                        │   of truth when  │
                                                        │   connected)     │
                                                        └──────────────────┘
```

- **Offline:** every module works — create a bill, tap items, checkout, print the receipt, edit inventory…
  All writes go to IndexedDB instantly.
- **Back online:** writes made offline are in the sync queue. On reconnect the app **flushes it
  automatically**, and a banner shows "Syncing… N pending · tap to sync now".
- **Connect a second device** → it pulls from Neon (Settings → Cloud database → Pull cloud → local).
- **Verified by automated tests** (`scripts/e2e-sync.mjs`): a sale made with the browser completely
  offline, then reconnecting, appears in the cloud database; the queue drains to zero.

## Tech stack

| Layer        | Choice                                                        |
| ------------ | ------------------------------------------------------------- |
| UI           | React 18 + TypeScript, Microsoft Fluent design system (CSS)   |
| Router       | React Router (hash-based, works on any static host)           |
| Local DB     | Dexie.js over IndexedDB — offline-first, reactive liveQuery   |
| Cloud DB     | Neon serverless Postgres via `@neondatabase/serverless` (HTTPS) |
| QR / UPI     | `qrcode` (generate payment QR) + `html5-qrcode` (camera scan) |
| Reports      | Recharts (bars, pie, category breakdown) + CSV export         |
| PWA          | `vite-plugin-pwa` — installable, precached, works offline     |

## Modules

- **Home** — today's / monthly revenue, inventory health, stock alerts, quick actions
- **Catalogue (Items)** — one form with three types:
  - **Standard item** — a simple sellable piece with its own price and stock.
  - **Variant** — a specific size/colour/material of a parent product, with SKU, **barcode**, auto SKU
    generator and a print-ready **barcode label** (camera or USB-scanner capture too).
  The form is a full-page editor at `#/items/new` and `#/items/:id/edit` (one file,
  `src/pages/Items.tsx`, serves both the catalogue list and the editor), mirroring the
  lithos-pos backoffice layout: breadcrumb, three type cards, two-column panels, and a
  per-component price override with an exact revenue split.
  - **Combo** — bundles items **and services** with quantities (e.g. Shirt + Trousers + 2× Socks + a free
    alteration). The combo keeps a virtual stock of `0`; availability is derived from its scarcest *item*
    component, and checking out deducts `component qty × combo qty` for items only — services carry no
    stock. "Use component total as combo price" prefills the price from items + service charges.
    Combo **cost** is derived from component cost prices *and bundled service costs*, and is stored on the
    sale line, so profit and margin in Reports stay correct for bundles. Each component can carry an
    optional **price override** (the reference "override price" field) — leave it blank to use the catalogue
    price, or type a value (↺ resets it) to weight a discounted bundle. The override is snapshotted on the
    sale line, so the revenue split in Reports is *exact* rather than proportional.

  Plus **modifiers** (alterations / embroidery / printing, with a flat charge *and* a cost so service margin
  is real) and **add-ons**
  (belts / buttons / accessories with their own stock). Combos, modifiers and add-ons are all snapshotted
  onto the sale row so old receipts stay correct after catalogue edits.
- **Billing (POS)** — tap-to-add cart, combo lines showing their bundled items, qty steppers, ✂️ per-line
  **modifiers & add-ons**, discount %, GST,
  customer + loyalty redeem, 4 payment modes, change calculator, **scan-to-add barcode bar** (USB scanner
  types + Enter, or camera), printable receipt / save PDF (80mm)
- **Payments & UPI** — live UPI QR for any amount (works with GPay/PhonePe/Paytm/BHIM), deep-link into UPI
  apps, download QR, plus **camera scan** of a customer's QR to capture their payee ID + amount
- **Sales Report** — revenue/profit/items/points metrics, revenue-by-day, payment mix, top items, category
  breakdown, **service margin** (per-service qty / charged / cost / margin %, since services carry a cost),
  bill history, CSV export (with service revenue + cost columns). Combo sales are **split across their
  components** for category revenue and top items, so bundles don't hide what actually sold; the split uses
  each component's snapshot value (override price when set, else list price) and always sums back to the
  original line revenue.
- **Customers** — profile, lifetime spend, point balance
- **Rewards & Loyalty** — auto points per ₹, 100 pts = ₹ off, redeem at billing, leaderboard, points ledger,
  manual adjust (bonus/deduct)
- **Settings** — store profile, GST rate, invoice prefix, UPI ID, loyalty rules, Neon connection,
  JSON backup/restore, sample data

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build + service worker in dist/
npm run preview    # serve the build
node scripts/e2e.mjs http://localhost:4173/       # functional test (needs preview running)
node scripts/e2e-sync.mjs http://localhost:4173/  # offline→online sync test
```

To install as an app: open in Chrome/Edge → ⋮ → **Install app**. On iPhone: Safari → Share → Add to Home Screen.
Or deploy `dist/` anywhere static (Netlify, Vercel, GitHub Pages).

## Connecting the Neon database

1. Create a database at [neon.tech](https://neon.tech) (free tier is fine). Copy the **connection string**
   (`postgresql://user:password@ep-xxxx.region.neon.tech/dbname`).
2. Open **Settings → Cloud database — Neon** in the app, paste the string, click **Connect**.
   - First connect: if the cloud is empty it **seeds everything from this device** (push). Afterwards it
     **pulls cloud → this device**, then runs in auto-sync mode.
   - Remote (analytics/other apps) can read the same tables directly via Postgres.
3. The string is remembered — the app auto-reconnects on next launch, and flushes any offline queue.

### Security note

The browser talks to Neon **directly over HTTPS with the app's connection string**, which is stored in the
browser's localStorage. That is acceptable for a single-store personal app (create a role limited to one DB),
but **for multi-user production you should route through a small backend** that holds the credentials and
exposes an API — the sync bridge in `src/db/sync.ts` + `src/db/neon.ts` is designed so only the transport
changes.

## Data & sync model

- **Idempotent client-generated IDs** (`genId()` in `src/db/db.ts`) — each record gets a stable integer id
  locally so the sync bridge and Postgres primary keys agree, even fully offline.
- **Write-through hooks** — Dexie `creating/updating/deleting` hooks append ops to a durable queue. When
  connected and online, ops flush as `INSERT … ON CONFLICT (id) DO UPDATE` (upsert) statements; failures are
  requeued and retried by a 10s loop + on the `online` event.
- **Sales items** are embedded JSON (`items_json`) inside the `sales` row — one sale = one cloud row.
  Each line carries the variant's size/colour/material/SKU plus any attached modifiers/add-ons, so the
  receipt and reports always show what was actually sold.
- **Catalog model** — `products` (parent, e.g. “Classic Shirt”) → `items` (sellable variants: size/colour/
  material + SKU + barcode), plus `modifiers` (services with a price) and `addons` (sellable extras with
  price + stock). All four tables flow through the same offline-first sync as sales/customers.
- **Bulk ops** (`pushAll`/`pullAll`) use Neon's HTTP `transaction()` batch so TRUNCATE + inserts run
  atomically in a single request.

## Project layout

```
src/
  db/          db.ts (Dexie schema, ids, helpers), neon.ts (cloud SQL), sync.ts (sync bridge), demo.ts,
               barcode.ts (JSBarcode data-URLs + SKU/barcode generation)
  pages/       Dashboard, Items (products & variants), Billing, Payments, Reports, Customers, Rewards, Settings
  components/  Layout, Dialog, Toast, BarcodeInput (camera + scanner), Receipt
  hooks/       useSettings
scripts/
  generate-icons.mjs   builds PWA icons (sharp)
  e2e.mjs              functional flow test (Chrome headless)
  e2e-sync.mjs         offline→online sync test (mock Neon)
  print-test.mjs       receipt print / save-PDF test
  e2e-sync.mjs         offline→online sync test against a mock Neon /sql server
```