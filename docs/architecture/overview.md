# LedgerPay System Architecture & Scaling Strategy

## High-Level Architecture

```mermaid
flowchart TD
  Client["Merchant Dashboard (React + Vite) / API Clients"] --> Proxy["Nginx Reverse Proxy"]
  Proxy --> AuthMW["Auth (Argon2id + JWT / API Keys) + RBAC + Rate Limit"]
  AuthMW --> API["Modular Monolith Express API (TypeScript)"]
  API --> Domain["Payment, Ledger, Wallet, Refund, Payout & Recon Services"]
  API --> RiskSvc["Python FastAPI Risk Engine (Rules + Experimental ML)"]
  Domain --> PG[("PostgreSQL Primary (BIGINT Minor Units + Row Locks)")]
  Domain --> Outbox["Transactional Outbox Table"]
  Outbox --> Worker["Background Worker (SKIP LOCKED + Consumer Dedup)"]
  Worker --> RMQ["RabbitMQ Topic Exchange"]
  Worker --> Webhooks["Signed Webhook Dispatcher (HMAC-SHA256 + SSRF Guard)"]
  API --> Prom["Prometheus /metrics -> Grafana"]
```

## Staged Scaling Strategy

- **Stage 1:** Modular monolith + PostgreSQL + Core Double-Entry Ledger + Payment APIs.
- **Stage 2:** Transactional outbox + Background workers + Redis cache + RabbitMQ topic fan-out.
- **Stage 3:** Multiple stateless API replicas behind Nginx/load balancer with PgBouncer connection pooling.
- **Stage 4:** Query optimization, read replicas for heavy analytics/reporting, monthly partitioning on `journal_entries` & `api_logs`, cold archival.
- **Stage 5:** Independent extraction of Risk Engine, Reconciliation matching workers, and Webhook delivery fleet.
- **Stage 6:** Evaluate merchant-based sharding and hot-account split sub-accounts only after measuring contention; cross-shard distributed ledger postings introduce two-phase commit / saga complexity and must not be adopted prematurely.
