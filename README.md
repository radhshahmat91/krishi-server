# KrishiHaat — Server

Express modular API for **KrishiHaat**, the farm-to-home harvest pre-order platform.

- **Live API:** TODO — add your deployed server URL here (health check: `/api/health`)
- **Client repo:** TODO — link your KrishiHaat client GitHub repository

## Test accounts (after `npm run seed`)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@krishihaat.com` | `Admin123` |
| Operator (verified) | `operator@krishihaat.com` | `Operator123` |
| Operator (verified) | `operator2@krishihaat.com` | `Operator123` |
| User (buyer) | `user@krishihaat.com` | `User123` |

## Architecture

Modular pattern — every feature has its own route, controller, service and Mongoose model:

```
src/modules/
├── user/     users collection (BetterAuth) + profile
├── crop/     crop master data (admin CRUD)
├── batch/    harvest batches, search/filter/sort/pagination, status flow
├── order/    pre-orders, server-calculated totals
├── payment/  SSLCommerz init, validation, callbacks, no-overselling settlement
├── ai/       Google Gemini (assistant, description writer, price suggestion)
└── admin/    operator + admin aggregation stats, user verification
src/middlewares/auth.js   verifyToken / verifyUser / verifyOperator / verifyAdmin
```

Exactly 5 app collections: `users`, `crops`, `batches`, `orders`, `payments`.

## Key endpoints

| Endpoint | Access | Purpose |
|---|---|---|
| `GET /api/batches?search=&category=&district=&sort=&page=&limit=9` | Public | Search/filter/sort/paginate |
| `GET /api/batches/latest` | Public | 6 newest open batches |
| `GET /api/batches/:id` | Public | Batch details |
| `POST/PATCH/DELETE /api/batches[/:id]` | Verified operator | Manage batches |
| `PATCH /api/batches/:id/status` | Verified operator | Dispatched / delivered / cancelled |
| `GET /api/batches/:id/orders` | Operator (owner) | Buyer list + summary |
| `POST /api/orders` | User | Create order + start SSLCommerz payment |
| `GET /api/orders/my`, `GET /api/payments/my` | User | Own orders / payment history |
| `POST /api/payment/success\|fail\|cancel\|ipn` | SSLCommerz | Payment callbacks |
| `POST /api/ai/assistant` | User | Gemini Harvest Assistant |
| `POST /api/ai/describe`, `POST /api/ai/price-suggestion` | Operator | Gemini operator tools |
| `GET /api/operator/stats` | Operator | Aggregation stats |
| `GET /api/admin/stats\|users\|batches\|payments` | Admin | Analytics + management |
| `PATCH /api/admin/users/:id/verify` | Admin | Verify / unverify operator |
| `POST/PATCH/DELETE /api/crops[/:id]` | Admin | Crop CRUD |

## Run locally

```bash
cp .env.example .env   # MONGODB_URI, BETTER_AUTH_*, SERVER_URL, SSLCommerz, GEMINI_API_KEY
npm install
npm run seed           # test accounts + 11 crops, 13 batches, orders, payments
npm run dev            # http://localhost:5000
npm test               # integration tests (in-memory MongoDB)
```

## npm packages

`express`, `mongoose`, `mongodb`, `better-auth` (seed), `jose`, `cors`, `helmet`,
`morgan`, `dotenv`; dev: `nodemon`, `mongodb-memory-server`.
