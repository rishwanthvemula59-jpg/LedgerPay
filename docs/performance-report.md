# LedgerPay Measured Performance & Verification Report

> **Scope & Environment:** All timings below were directly measured on the local Apple Silicon (`arm64`, macOS) development host running Node.js `v22.23.5`, Python `3.9.6` FastAPI Risk Engine (`uvicorn`), and embedded PostgreSQL (`PGlite`) seeded with 12 merchants, 500 customers, 10,000 payments, 800 refunds, 250 settlements, 200 payouts, and 25,000+ double-entry journal entries. External managed PostgreSQL / Redis / RabbitMQ clusters under multi-node concurrency were not benchmarked here; `tests/load/payment-throughput.k6.js` is provided for cluster load testing.

## 1. Measured API & ML Latency Benchmarks

| Workload | Requests | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | ---: | ---: | ---: | ---: |
| `GET /api/v1/payments?page=1&pageSize=20` | 100 | 10.25 | 11.84 | 19.50 |
| `GET /api/v1/reports/overview?range=30d&granularity=daily` | 40 | 9.13 | 10.33 | 10.35 |
| `POST /api/v1/payments` (Idempotency + Risk + Ledger + Outbox) | 30 | 21.19 | 23.27 | 25.16 |
| Python FastAPI `POST /score` (3-model ensemble) | 50 | 4.59 | 5.21 | 5.43 |

## 2. Seed & Migration Throughput

- Schema migration + controlled PL/pgSQL procedures + full deterministic dataset seed (10,000 payments, 25,000+ journal entries, 800 refunds, 250 settlements, 200 payouts, 150 reconciliation cases, 200 risk cases, 2,000 webhook deliveries) completed in ~2.5 seconds per test-suite initialization.

## 3. Experimental ML Benchmarks (Synthetic Dataset)

Evaluated by `apps/risk-engine/app/models.py` on 2,000 synthetic labeled transactions (25% holdout split). Experimental advisory metrics are served live via `GET /metrics` on the FastAPI risk engine and displayed in `/app/risk`.

## 4. Automated Test Summary

- **Vitest Integration, Security, Concurrency & Chaos (`npm test`):** 3 test files, 10/10 tests passed.
- **Python FastAPI Risk Engine (`pytest`):** 3/3 tests passed.
- **Playwright E2E & Responsive Visual Audit (`npm run test:e2e`):** 1/1 comprehensive multi-route & mobile/desktop suite passed with zero console/page errors and zero horizontal overflow across 20 routes.
