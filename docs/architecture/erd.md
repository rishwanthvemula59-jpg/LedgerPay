# LedgerPay Entity-Relationship Diagram & Database Operations

## Core Entity-Relationship Diagram

```mermaid
erDiagram
  MERCHANTS ||--o{ MERCHANT_MEMBERS : has
  USERS ||--o{ MERCHANT_MEMBERS : belongs
  MERCHANTS ||--o{ CUSTOMERS : owns
  MERCHANTS ||--o{ ACCOUNTS : owns
  ACCOUNTS ||--|| ACCOUNT_BALANCES : tracks
  ACCOUNTS ||--o| WALLETS : backs
  MERCHANTS ||--o{ LEDGER_TRANSACTIONS : posts
  LEDGER_TRANSACTIONS ||--|{ JOURNAL_ENTRIES : contains
  ACCOUNTS ||--o{ JOURNAL_ENTRIES : records
  MERCHANTS ||--o{ ORDERS : creates
  ORDERS ||--o{ PAYMENTS : fulfills
  CUSTOMERS ||--o{ PAYMENTS : initiates
  PAYMENTS ||--o{ REFUNDS : reverses
  MERCHANTS ||--o{ SETTLEMENTS : receives
  MERCHANTS ||--o{ PAYOUTS : sends
  BENEFICIARIES ||--o{ PAYOUTS : receives
  MERCHANTS ||--o{ OUTBOX_EVENTS : emits
  MERCHANTS ||--o{ RECONCILIATION_CASES : investigates
  PAYMENTS ||--o| RISK_SCORES : evaluates
  PAYMENTS ||--o| RISK_CASES : queues
```

## Backup & Recovery Procedures

1. **Logical Backup:**
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --no-owner --file="ledgerpay-$(date +%F).dump"
   ```
2. **Restore & Integrity Verification:**
   ```bash
   pg_restore --clean --if-exists --dbname="$DATABASE_URL" ledgerpay-YYYY-MM-DD.dump
   ```
   After restore, execute `SELECT * FROM reconstruct_merchant_balances(merchant_id);` to verify every account's materialized `posted_minor` equals the sum of immutable `journal_entries`.
