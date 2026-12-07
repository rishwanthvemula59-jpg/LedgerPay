# LedgerPay — Enterprise Financial Infrastructure Platform (Sandbox)

> **Sandbox Notice:** LedgerPay is a production-inspired **sandbox** financial infrastructure platform built for engineering demonstration. It does **not** claim PCI DSS certification, RBI payment aggregator authorization, or production banking readiness without independent security, legal, and compliance audits.

**Tagline:** *Financial infrastructure built for trust. Move money. Maintain accuracy. Manage risk.*

---

## Architecture Overview

LedgerPay is structured as a TypeScript + Python monorepo:

- `apps/dashboard` — React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, TanStack Table, Recharts, Lucide React
- `apps/api` — Node.js, Express, TypeScript, PostgreSQL (`pg` primary + `@electric-sql/pglite` zero-dependency local fallback), Argon2id (`hash-wasm`), JWT rotation (`jose`), Pino, Prometheus
- `apps/worker` — Transactional outbox dispatcher (`FOR UPDATE SKIP LOCKED`), RabbitMQ publisher, consumer deduplication (`processed_events`), HMAC-SHA256 webhook delivery
- `apps/risk-engine` — Python FastAPI experimental ML scoring & explanation service (Isolation Forest, Logistic Regression, Random Forest)
- `packages/` — `shared-types`, `validation`, `event-contracts`, `sdk`, `ui`
- `database/` — PostgreSQL schema migrations, PL/pgSQL double-entry ledger & balance reconstruction procedures, deterministic synthetic seed dataset

```mermaid
flowchart LR
  User["Browser / Client"] --> Dashboard["apps/dashboard (React + Vite)"]
  Dashboard -->|"/api/v1/*"| API["apps/api (Express + TS)"]
  API -->|"ACID + PL/pgSQL"| DB[("PostgreSQL 16")]
  API -->|"Score Transaction"| Risk["apps/risk-engine (FastAPI ML)"]
  DB -->|"Outbox Events"| Worker["apps/worker (Outbox Dispatcher)"]
  Worker -->|"HMAC-SHA256"| Webhooks["Merchant Webhooks"]
```

### Key Engineering Highlights
- **Idempotency & Concurrency:** `Idempotency-Key` replay & `409` conflict detection; `SELECT ... FOR UPDATE` wallet locking.
- **Double-Entry Ledger:** Balanced journal entries enforced at the database layer with full balance reconstruction.
- **Transactional Outbox:** Crash-safe event dispatch (`FOR UPDATE SKIP LOCKED`) with consumer deduplication.
- **Security:** Argon2id password hashing, JWT rotation, strict multi-tenant RBAC, and SSRF-protected HMAC webhooks.

---

## Quick Start (Zero-Dependency Local Sandbox Mode)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   npm run build:packages
   ```
3. Start the API (automatically runs migrations, seeds 12 merchants, 500 customers, 10,000 payments, and 25,000+ balanced journal entries using PGlite if PostgreSQL is not running):
   ```bash
   USE_PGLITE=true npm run dev:api
   ```
4. Start the Dashboard in a second terminal:
   ```bash
   npm run dev:dashboard
   ```
5. Open `http://localhost:5173`.

### Full Docker Stack (PostgreSQL, Redis, RabbitMQ, API, Worker, Risk Engine, Prometheus, Grafana)

```bash
docker compose up --build
```

For memory-constrained machines:

```bash
docker compose -f docker-compose.lite.yml up --build
```

---

## Pre-Seeded Sandbox Demo Accounts

Password for all demo accounts: `LedgerPay#2026`

| Email | Role | Workspace |
| --- | --- | --- |
| `owner@kaverimerchant.in` | Merchant Owner | Kaveri Retail Pvt Ltd |
| `finance@kaverimerchant.in` | Finance Officer | Kaveri Retail Pvt Ltd |
| `risk@kaverimerchant.in` | Risk Analyst | Kaveri Retail Pvt Ltd |
| `dev@kaverimerchant.in` | Developer | Kaveri Retail Pvt Ltd |
| `auditor@kaverimerchant.in` | Auditor | Kaveri Retail Pvt Ltd |
| `admin@ledgerpay.in` | Platform Administrator | All Merchants |

---

## Demo Walkthrough

1. **Public Site & Onboarding:** Visit `/` -> click **Explore Sandbox Dashboard** -> use **Sandbox Role Quick Sign-In** or explore `/onboarding`.
2. **Home Dashboard:** Inspect INR-formatted KPIs (`₹1.24 Cr`, `₹1,25,000.00`), payment throughput chart, payment method mix, settlement summary, and operational attention queues.
3. **Transactions & Payment Lifecycle:** Open `/app/transactions`, filter by status/method/provider, open a payment detail page to inspect the chronological timeline, double-entry journal postings, refunds, and provider attempts.
4. **Wallets & Financial Ledger:** Visit `/app/wallets` to execute an atomic internal transfer, then inspect `/app/ledger` to verify `Debits == Credits` and trigger **Reconstruct Balances**.
5. **Reconciliation Command Center:** Visit `/app/reconciliation`, load a sample PSP CSV, execute the multi-pass matching engine, and inspect side-by-side differences in the split-panel workspace.
6. **Risk Intelligence Center:** Open `/app/risk` and `/app/risk/queue` to inspect risk signals, experimental ML benchmarks, and submit an analyst review decision.
7. **Sandbox Simulation Lab:** Open `/app/developers/sandbox` to trigger live backend scenarios including **Duplicate Payment Request (Idempotency)** and **Concurrent Wallet Transfers (Overdraft Guard)**.

---

## Verification & Testing Commands

```bash
npm run typecheck
npm run lint
npm test
pytest apps/risk-engine/tests
npm run test:e2e
```

---

## Known Limitations & Production-Readiness Checklist

- **Sandbox-Only Connectors:** Razorpay Test Mode, Stripe Sandbox, and Mock PSP adapters simulate upstream calls; live bank rails (IMPS/NEFT/RTGS) and live card processing are disabled.
- **Experimental ML Risk Scoring:** Trained strictly on synthetic datasets; not calibrated on live fraud chargeback telemetry.
- **Before any production deployment:**
  - Provision KMS-backed secrets rotation and HSM-protected signing keys.
  - Complete independent PCI DSS Level 1 / SOC 2 Type II / local regulatory assessments.
  - Enable TLS termination, WAF rules, and read replicas for analytical workloads.
  - Run sustained multi-hour k6 load tests against managed PostgreSQL + RabbitMQ clusters.
