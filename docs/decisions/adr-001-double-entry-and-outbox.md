# ADR-001: Controlled PostgreSQL Double-Entry Posting & Transactional Outbox

## Decision
All authoritative monetary amounts are stored as integer minor units (`BIGINT`) in PostgreSQL and posted exclusively through the `post_ledger_transaction(...)` PL/pgSQL procedure.

## Rationale
- Cross-row balancing (`SUM(debits) == SUM(credits)` per currency) cannot be reliably enforced with a single row-level `CHECK` constraint.
- Acquiring `SELECT ... FOR UPDATE` locks in ascending `account_id` UUID order prevents deadlocks across concurrent transfers while enforcing `disallow_negative` invariants atomically.
- Recording `outbox_events` inside the same ACID database transaction prevents dual-write drift between PostgreSQL and RabbitMQ/webhooks.
