# LedgerPay — Official Documentation Reference Mapping

> **Sandbox Notice:** LedgerPay is a sandbox financial infrastructure implementation inspired by established payment, ledger, and risk platforms. It is not PCI DSS certified, RBI-authorized, or production-ready without independent security, legal, and compliance verification.

This document records the official documentation reviewed prior to designing and implementing **LedgerPay**, the concepts adopted, architectural implementation decisions, and explicit differences between LedgerPay and each reference product.

---

## 1. Razorpay — Primary Product, Merchant Dashboard & India Payments Reference

- **Source:** [https://razorpay.com/docs/](https://razorpay.com/docs/)
- **Sections Reviewed:**
  - Merchant Dashboard & Navigation Hierarchy
  - Test Mode vs. Live Mode (`rzp_test_` / `rzp_live_` separation)
  - Orders API (`POST /orders`, `order.paid` integrity lock before checkout)
  - Payments API (`payment.authorized`, `payment.captured`, `payment.failed`, manual vs. automatic capture)
  - Refunds API (partial & full refunds, `refund.created`, `refund.processed`, `refund.failed`)
  - Settlements & T+1/T+2 Payout Cycles
  - Payment Links (`payment_link.paid`, `payment_link.partially_paid`, `payment_link.expired`) & Payment Pages
  - Webhooks (`X-Razorpay-Signature` HMAC-SHA256 verification, `x-razorpay-event-id` deduplication)
  - Merchant Onboarding & Reports
- **Concepts Adopted in LedgerPay:**
  - **Visual & Navigation Hierarchy:** Deep navy left sidebar (`#0B1739`) with crisp white/cool-gray workspace (`#F5F7FA` / `#FFFFFF`), restrained `#2563EB` accents, high-density financial tables, INR formatting (`₹1,25,000.00`, `₹1.24 Cr`, `₹12.45 L`), and Indian payment method mix (UPI, Cards, NetBanking, Wallets).
  - **Order-Before-Payment Integrity:** Orders lock expected amount/currency/receipt prior to payment attempt execution.
  - **Explicit Test/Sandbox Separation:** Environment badge in topbar, `lp_test_` / `lp_live_` prefixed keys, and a clearly labeled simulated checkout page that never collects real card numbers, CVVs, or UPI PINs.
  - **HMAC Webhook Verification & Event ID Deduplication:** Webhook payloads carry HMAC-SHA256 signatures (`X-LedgerPay-Signature`) and unique event IDs (`X-LedgerPay-Event-Id`) plus replay timestamp protection.
- **Key Differences:**
  - LedgerPay exposes an underlying double-entry accounting ledger, multi-provider orchestration layer, and split-panel reconciliation command center directly inside the merchant/ops workspace, whereas Razorpay abstracts internal accounting behind merchant balance/settlement views.
  - Onboarding is explicitly marked as synthetic sandbox onboarding and never collects real Aadhaar, PAN, or bank credentials.
bcbgth
---

## 2. Stripe — Resource-Oriented API & Developer Experience

- **Source:** [https://docs.stripe.com/api](https://docs.stripe.com/api)
- **Sections Reviewed:**
  - Resource-oriented REST API design
  - Payment Intents lifecycle (`create`, `confirm`, `capture`, `cancel`)
  - Idempotent Requests (`Idempotency-Key` header up to 255 chars, parameter hash comparison)
  - Refunds & Payouts resources
  - Events (`/v1/events`) & asynchronous webhook delivery
  - Cursor-based Pagination (`limit`, `starting_after`, `ending_before`)
  - Structured Error Handling (`type`, `code`, `message`, `param`, `doc_url`)
- **Concepts Adopted in LedgerPay:**
  - **Idempotency Guarantees:** Durable PostgreSQL `processed_requests` table keyed by `(merchant_id, operation, idempotency_key)` storing a SHA-256 request payload hash. Identical retries return the cached response; reusing a key with different parameters returns HTTP `409 Conflict` (`idempotency_error`).
  - **Cursor Pagination:** High-volume list endpoints support cursor pagination (`limit`, `starting_after`, `ending_before`, `has_more`) alongside filter/sort metadata for operational tables.
  - **Structured Error Envelope:** Standardized JSON errors `{ error: { type, code, message, param, request_id, doc_url } }`.
  - **Developer Portal UX:** One-time secret key reveal on creation, request inspection drawer with sensitive field redaction, API logs with correlation IDs, and copyable cURL/JS/Python snippets.
- **Key Differences:**
  - LedgerPay uses minor units in `BIGINT` (paise for INR, cents for USD) serialized safely in JSON and formatted via explicit currency rules; it never aggregates across currencies without explicit FX conversion rules.

---

## 3. Stripe Radar — Risk Intelligence & Fraud Investigation

- **Source:** [https://docs.stripe.com/radar](https://docs.stripe.com/radar)
- **Sections Reviewed:**
  - Risk Evaluations & Scoring (`0–99` numeric score, `normal` / `elevated` / `highest` levels)
  - Fraud Detection Signals (device, velocity, failure streaks, high-value thresholds)
  - Cascading Rules Engine (`Allow`, `Block`, `Review`, `Request 3DS`)
  - Manual Review Queues & Two-Column Transaction Investigation Workspace
- **Concepts Adopted in LedgerPay:**
  - **0–99 Risk Score & Tiered Classification:** Every payment receives a score (`0–99`) mapped to `normal` (0–39), `elevated` (40–74), and `highest` (75–99).
  - **Deterministic Rule Evaluation + Experimental ML:** Deterministic rules evaluate first in strict priority order (`Allow`, `Block`, `Review`, `Step-Up Auth`), complemented by a Python FastAPI ML service (Isolation Forest, Logistic Regression, Random Forest) trained on clearly labeled synthetic datasets.
  - **Human-in-the-Loop Review Queue:** Flagged/elevated transactions enter a review queue with a two-column investigation screen (signals, velocity, customer history, rule hits on the left; score, decision status, analyst assignment, and lifecycle-guarded actions on the right).
  - **AI Explanations Guardrail:** Explanations summarize only recorded risk signals; neither LLMs nor ML models autonomously authorize payments or move funds.
- **Key Differences:**
  - Stripe Radar trains on global multi-merchant network telemetry; LedgerPay's ML models run locally on synthetic experimental data with explicit precision/recall/F1/PR-AUC/FPR reporting.

---

## 4. Formance — Programmable Double-Entry Ledger & Financial Flows

- **Source:** [https://docs.formance.com/](https://docs.formance.com/)
- **Sections Reviewed:**
  - Double-Entry Ledger Core (debits = credits per currency, atomic & immutable)
  - Hierarchical Colon-Separated Account Addressing (e.g., `merchants:{id}:available`, `psp:clearing`, `users:{id}:wallet`)
  - Wallets & Holds abstraction
  - Orchestration Flows & Continuous Reconciliation
- **Concepts Adopted in LedgerPay:**
  - **Hierarchical Account Naming:** Structured account paths (`platform:fees:revenue`, `merchant:{id}:available`, `merchant:{id}:pending`, `merchant:{id}:reserved`, `psp:{provider}:clearing`, `customer:{id}:wallet`).
  - **Immutable Journal + Reversal Corrections:** Posted journal entries cannot be updated or deleted; adjustments and error corrections always emit new compensating/reversal `ledger_transactions`.
  - **Wallet Balances Derived from Ledger:** Wallet available, pending, and reserved balances are materialized views/projections atomically updated inside the same database transaction as journal postings and verifiable via balance reconstruction.
- **Key Differences:**
  - Rather than implementing a full Numscript DSL interpreter, LedgerPay uses typed domain posting templates in TypeScript backed by a controlled PostgreSQL posting procedure (`post_ledger_transaction`).

---

## 5. Modern Treasury — Ledger Operations, Balances & Reconciliation

- **Source:** [https://docs.moderntreasury.com/ledgers/docs](https://docs.moderntreasury.com/ledgers/docs)
- **Sections Reviewed:**
  - Ledger Accounts, Ledger Transactions, and Ledger Entries
  - Multi-state Balances (`posted_balance`, `pending_balance`, `available_balance`)
  - Write Atomicity & Shared Transaction Status
  - Pending vs. Posted Immutability & Reversals
  - Internal Account vs. Ledger Account Reconciliation & Variance Resolution
- **Concepts Adopted in LedgerPay:**
  - **Three-State Balance Model:** Accounts and wallets distinguish `available_balance` (spendable/payout-eligible), `pending_balance` (in-flight authorizations/unsettled captures), and `reserved_balance` (held for pending payouts/disputes).
  - **All-or-Nothing Double-Entry Posting:** Every `ledger_transaction` requires >= 2 `journal_entries` with at least one debit and one credit where `SUM(debits) == SUM(credits)` per currency.
  - **Reconciliation Command Center:** Split-panel investigation workspace comparing internal LedgerPay records against external PSP/bank CSV records, tracking daily variance, match confidence, and case resolution audit trails.
- **Key Differences:**
  - LedgerPay focuses on PSP/acquirer settlement file matching (exact ID, provider ref, amount/currency, date window, partial, one-to-many, duplicates) in addition to bank cash variance tracking.

---

## 6. TigerBeetle — Financial Correctness, Invariants & Two-Phase Transfers

- **Source:** [https://docs.tigerbeetle.com/](https://docs.tigerbeetle.com/)
- **Sections Reviewed:**
  - Debit-Credit Accounting & Balance Invariants (`debits_must_not_exceed_credits`)
  - Two-Phase Transfers (`pending` -> `post_pending_transfer` / `void_pending_transfer`)
  - Concurrency Safety & Linked Atomic Chains
  - Immutable Correcting Transfers
- **Concepts Adopted in LedgerPay:**
  - **Consistent Lock Ordering:** Concurrent PostgreSQL transactions acquire `SELECT ... FOR UPDATE` locks on `account_balances` sorted deterministically by `account_id` ascending to eliminate deadlocks.
  - **Non-Negative Balance Invariants:** Accounts configured with `disallow_negative = true` enforce balance invariants atomically inside the posting transaction so simultaneous withdrawals or transfers cannot overdraft.
  - **Two-Phase Reservations:** Authorized payments and pending payouts reserve funds into pending/reserved buckets before final settlement/capture or void/release.
- **Key Differences:**
  - TigerBeetle is a specialized single-purpose deterministic financial engine using fixed 128-bit integer records; LedgerPay implements these safety invariants in PostgreSQL using `BIGINT` minor units, ordered row-level locks, and controlled SQL posting procedures.

---

## 7. Adyen — Enterprise Payment Lifecycle & Modifications

- **Source:** [https://docs.adyen.com/](https://docs.adyen.com/)
- **Sections Reviewed:**
  - Authorization vs. Automatic/Manual/Delayed Capture
  - Modifications (`/cancels` for authorized, `/refunds` for captured)
  - Payment Method Capability Differences
  - Asynchronous Webhooks (`AUTHORISATION`, `CAPTURE`, `REFUND`) & Settlement Reporting
- **Concepts Adopted in LedgerPay:**
  - **Strict Payment State Machine:** Enforces valid transitions across `created -> processing -> authorized -> captured -> partially_refunded / refunded`, plus `failed`, `unknown` (timeouts), and `cancelled`.
  - **Method & Provider Capability Matrix:** UPI/NetBanking support immediate capture flows, whereas Cards support auth-then-capture and void/cancel prior to capture.
  - **Uncertain Outcome Handling:** Provider timeouts move payments to `unknown` rather than falsely failing them; resolution occurs via provider status polling or verified webhook arrival.
- **Key Differences:**
  - LedgerPay routes payments through a unified provider adapter layer rather than operating as a direct card-scheme acquirer.

---

## 8. Hyperswitch — Payment Orchestration, Routing & Provider Observability

- **Source:** [https://hyperswitch.io/](https://hyperswitch.io/) & [https://docs.hyperswitch.io/](https://docs.hyperswitch.io/)
- **Sections Reviewed:**
  - Payment Connectors & Unified API Schema
  - Intelligent Routing (cost, success rate, currency, failover)
  - Provider Observability & Cost Analysis
  - Settlement Reconciliation
- **Concepts Adopted in LedgerPay:**
  - **Provider Adapter Interface (`PaymentProviderAdapter`):** Standardized contract (`createPayment`, `authorize`, `capture`, `refund`, `queryStatus`, `fetchSettlements`, `verifyWebhook`) implemented by `MockPspAdapter`, `RazorpayTestAdapter`, and `StripeSandboxAdapter`.
  - **Configurable Fault Injection in Mock PSP:** Simulates success, failure, timeout, delayed response, duplicate callback, out-of-order callback, and settlement mismatch—explicitly honoring capability metadata and never blindly retrying an `unknown` timeout on a second PSP (preventing double charges).
  - **Provider Performance & Cost Observability:** Reports workspace tracks authorization rates, latency, and fee structures per connector.
- **Key Differences:**
  - LedgerPay focuses on 3 core connectors (Mock PSP, Razorpay Test Mode, Stripe Sandbox) with transparent routing rules rather than 300+ production acquirer integrations.
