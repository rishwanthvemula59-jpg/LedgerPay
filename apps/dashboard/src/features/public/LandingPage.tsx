import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  GitCompare,
  Layers,
  Lock,
  ShieldAlert,
  Terminal,
  Zap,
} from 'lucide-react';
import { CodeViewer } from '@ledgerpay/ui';
import { LedgerPayLogo } from '../../components/AppShell.js';

const SAMPLE_REQUEST = `curl https://sandbox.ledgerpay.in/api/v1/payments \\
  -H "Authorization: Bearer lp_test_9f83c2a1..." \\
  -H "Idempotency-Key: idem_7c49a20b-3f11-48be" \\
  -H "Content-Type: application/json" \\
  -d '{
    "customerId": "cust_419a80e1",
    "amountMinor": "248500",
    "currency": "INR",
    "paymentMethod": "upi",
    "captureMode": "automatic",
    "description": "Order #INV-2026-0842"
  }'`;

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#172B4D]">
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-[#0B1739] text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="focus:outline-none">
            <LedgerPayLogo />
          </Link>
          <nav className="hidden items-center gap-6 text-[13px] font-medium text-[#CBD5E1] md:flex">
            <a href="#infrastructure" className="hover:text-white">
              Infrastructure
            </a>
            <a href="#architecture" className="hover:text-white">
              Architecture
            </a>
            <a href="#developers" className="hover:text-white">
              Developers
            </a>
            <Link to="/signin" className="hover:text-white">
              Sign in
            </Link>
            <Link
              to="/signup"
              className="rounded-[6px] bg-[#2563EB] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
            >
              Open Sandbox
            </Link>
          </nav>
          <div className="flex items-center gap-2 md:hidden">
            <Link to="/signin" className="rounded-[6px] border border-[#1E2E58] px-3 py-1.5 text-[12px] text-white">
              Sign in
            </Link>
            <Link to="/signup" className="rounded-[6px] bg-[#2563EB] px-3 py-1.5 text-[12px] text-white">
              Sandbox
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b border-[#E2E8F0] bg-[#0B1739] py-16 text-white sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-[6px] border border-[#1E3A8A] bg-[#14264D] px-3 py-1 text-[12px] font-medium text-[#93C5FD]">
              Sandbox Financial Infrastructure Platform
            </span>
            <h1 className="mt-4 text-[34px] font-semibold leading-tight tracking-[-0.02em] sm:text-[42px]">
              Financial infrastructure built for trust.
            </h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[#CBD5E1]">
              Move money. Maintain accuracy. Manage risk. LedgerPay unifies API-first payment orchestration, an
              immutable double-entry ledger, automated settlement reconciliation, and explainable risk intelligence in
              one workspace.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/signin"
                className="inline-flex items-center gap-2 rounded-[6px] bg-[#2563EB] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#1D4ED8]"
              >
                Explore Sandbox Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-[6px] border border-[#334155] bg-[#14264D] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#1E2E58]"
              >
                Create Sandbox Account
              </Link>
            </div>
            <p className="mt-4 text-[12px] text-[#94A3B8]">
              Designed for INR-first commerce (UPI, Cards, NetBanking, Wallets) with multi-currency isolation.
            </p>
          </div>
          <div className="lg:col-span-5">
            <CodeViewer title="POST /api/v1/payments · Idempotent Payment Execution" code={SAMPLE_REQUEST} />
          </div>
        </div>
      </section>

      {/* Core Pillars */}
      <section id="infrastructure" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-[#172B4D]">
            Four integrated financial systems
          </h2>
          <p className="mt-2 text-[14px] text-[#64748B]">
            Every transaction flows atomically through payment state transitions, double-entry postings, risk
            evaluations, and settlement matching.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#EFF6FF] text-[#2563EB]">
              <Zap className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-[16px] font-semibold text-[#172B4D]">Payment Orchestration & Gateway</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[#64748B]">
              Order-locked amounts, manual and automatic capture, partial refunds, payment links, and multi-connector
              abstraction across Mock PSP fault injection, Razorpay Test Mode, and Stripe Sandbox.
            </p>
          </div>

          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#EFF6FF] text-[#2563EB]">
              <BookOpen className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-[16px] font-semibold text-[#172B4D]">Double-Entry Financial Ledger</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[#64748B]">
              Immutable journal transactions balanced per currency using integer minor units (BIGINT), consistent
              ordered row locks preventing overdrafts, and deterministic balance reconstruction.
            </p>
          </div>

          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#EFF6FF] text-[#2563EB]">
              <GitCompare className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-[16px] font-semibold text-[#172B4D]">Reconciliation Command Center</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[#64748B]">
              CSV settlement file ingestion, exact and fuzzy multi-pass matching, duplicate detection, and a split-panel
              case workspace comparing internal LedgerPay entries against external PSP statements.
            </p>
          </div>

          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#EFF6FF] text-[#2563EB]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-[16px] font-semibold text-[#172B4D]">Risk Intelligence & Review Queue</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[#64748B]">
              Deterministic rule cascades combined with Python FastAPI experimental ML models (Isolation Forest,
              Logistic Regression, Random Forest) and signal-grounded explanations for human reviewers.
            </p>
          </div>
        </div>
      </section>

      {/* Architecture & Reliability */}
      <section id="architecture" className="border-y border-[#E2E8F0] bg-[#F8FAFC] py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-[#172B4D]">
                Engineered for financial correctness
              </h2>
              <p className="mt-2 text-[14px] text-[#64748B]">
                Built as a modular monolith with transactional outbox delivery, strict idempotency checks, and durable
                PostgreSQL constraints.
              </p>
              <ul className="mt-6 space-y-3 text-[13px] text-[#172B4D]">
                {[
                  'PostgreSQL BIGINT minor units — zero floating-point rounding drift.',
                  'Transactional outbox commits domain state, journal entries, and events together.',
                  'Timeout uncertainty preserved as status_unknown rather than false failure.',
                  'Ordered account locking prevents concurrent overdrafts and deadlocks.',
                  'HMAC-SHA256 signed webhooks with replay window and SSRF validation.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16865C]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4">
                <Layers className="h-4 w-4 text-[#2563EB]" />
                <p className="mt-2 text-[13px] font-semibold">Transactional Outbox</p>
                <p className="mt-1 text-[12px] text-[#64748B]">
                  Worker restarts never lose committed financial events or webhook deliveries.
                </p>
              </div>
              <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4">
                <Lock className="h-4 w-4 text-[#2563EB]" />
                <p className="mt-2 text-[13px] font-semibold">Argon2id + RBAC</p>
                <p className="mt-1 text-[12px] text-[#64748B]">
                  Backend-enforced tenant isolation and six granular operational roles.
                </p>
              </div>
              <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 sm:col-span-2">
                <Terminal className="h-4 w-4 text-[#2563EB]" />
                <p className="mt-2 text-[13px] font-semibold">Interactive Sandbox Simulation Lab</p>
                <p className="mt-1 text-[12px] text-[#64748B]">
                  Trigger idempotency conflicts, concurrent wallet withdrawals, provider timeouts, and settlement
                  mismatches directly against the live backend database.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Developer Preview */}
      <section id="developers" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="flex flex-col justify-between gap-6 rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-[20px] font-semibold text-[#172B4D]">Ready to inspect the platform?</h2>
            <p className="mt-1 text-[13px] text-[#64748B]">
              Sign in with pre-seeded sandbox accounts for Merchant Owner, Finance Officer, Risk Analyst, Developer, or
              Auditor roles.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/signin"
              className="rounded-[6px] bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
            >
              Sign in to Sandbox
            </Link>
            <Link
              to="/onboarding"
              className="rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
            >
              Guided Onboarding
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC] py-8 text-[12px] text-[#64748B]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <p>
            <strong className="font-semibold text-[#172B4D]">LedgerPay</strong> — Sandbox Financial Infrastructure
            Platform. Synthetic demonstration environment; not licensed for live payment processing.
          </p>
          <div className="flex items-center gap-4">
            <Link to="/signin" className="hover:text-[#172B4D]">
              Dashboard
            </Link>
            <Link to="/signup" className="hover:text-[#172B4D]">
              Register
            </Link>
            <Link to="/onboarding" className="hover:text-[#172B4D]">
              Onboarding
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
