# SnapServe Client

Frontend for **SnapServe** — a restaurant management and POS platform. Built with Next.js, React, TypeScript, and Tailwind CSS. Talks to the SnapServe backend API for auth, sales, inventory, menu, purchases, reports, and more.

![SnapServe preview](./banner.png)

## Stack

- **Next.js** 16.x (App Router)
- **React** 19
- **TypeScript**
- **Tailwind CSS** v4
- **Axios** for API calls
- **ApexCharts**, **FullCalendar**, **TipTap**, **Monaco**, **Handlebars** (bill/KOT print templates)

## Prerequisites

- Node.js 20.x or later (18.x may work)
- A running [SnapServe backend](https://github.com/rispitlanka) API (default local URL: `http://localhost:5000`)

## Getting started

1. Clone the repo:

   ```bash
   git clone https://github.com/rispitlanka/snapserve-client.git
   cd snapserve-client
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Configure environment:

   ```bash
   cp .env.example .env.local
   ```

   Set `NEXT_PUBLIC_API_URL` to your backend base URL (see `.env.example`).

4. Start the dev server:

   ```bash
   npm run dev
   ```

   App runs at [http://localhost:3000](http://localhost:3000).

   > `npm run dev` uses webpack. For Turbopack: `npm run dev:turbo`.

## Scripts

| Command             | Description            |
| ------------------- | ---------------------- |
| `npm run dev`       | Dev server (webpack)   |
| `npm run dev:turbo` | Dev server (Turbopack) |
| `npm run build`     | Production build       |
| `npm start`         | Serve production build |
| `npm run lint`      | ESLint                 |
| `npm run format`    | Prettier               |
| `npm test`          | Lint + build           |

## Roles & features

Access is role-based (`superadmin`, `admin`, `cashier`).

### Superadmin

- Multi-restaurant management and restaurant admins
- Subscriptions and platform reports
- Global print config

### Restaurant admin

- Dashboard, sales, expenses, staff, suppliers
- Inventory (items, brands, categories, sub-categories)
- Menu (items, categories, variants, add-ons)
- Purchases (summary, invoices, settlements)
- Customers and credit settlement
- Assets
- Reports (sales, customer sales, menu sales, inventory usage, purchases, closed registers, P&L)
- Settings (tables, registers, system controls, printing, restaurant details)

### Cashier

- Cashier dashboard and POS (`/pos`)
- Sales summary, public/pending orders
- Customers, credit settlement, petty cash, cashier notes

## Environment

| Variable              | Description                     |
| --------------------- | ------------------------------- |
| `NEXT_PUBLIC_API_URL` | Backend API base URL (required) |

Copy `.env.example` → `.env.local` for local development. For production (e.g. Vercel), set the same variable in the host dashboard.

## Project layout

```
src/
  app/           # Next.js App Router pages (admin, auth, POS, public bill)
  components/    # UI and feature clients
  context/       # React context (e.g. sidebar)
  hooks/
  icons/
  layout/        # Shell, header, sidebar, navigation config
  lib/           # API clients, auth, print, reports, formatting
  types/
public/
  templates/     # Handlebars bill & KOT templates
docs/
  print.md       # Bill template variables
  settings.md    # Print settings reference
```

## Docs

- [Bill template variables](./docs/print.md)
- [Bill print settings](./docs/settings.md)

## License

MIT — see [LICENSE](./LICENSE).
