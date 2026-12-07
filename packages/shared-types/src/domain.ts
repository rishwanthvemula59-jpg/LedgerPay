import type { CurrencyCode } from './money.js';
import type { RoleName } from './rbac.js';
import type {
  PaymentMethodType,
  PaymentStatus,
  PayoutStatus,
  ProviderCode,
  RefundStatus,
  RiskLevel,
} from './states.js';

export type EnvironmentMode = 'sandbox' | 'live';

export interface MerchantSummary {
  id: string;
  name: string;
  legalName: string;
  businessCategory: string;
  defaultCurrency: CurrencyCode;
  environment: EnvironmentMode;
  status: 'active' | 'onboarding' | 'suspended';
  role: RoleName;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  merchants: MerchantSummary[];
}

export interface PaymentRecord {
  id: string;
  merchantId: string;
  orderId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  amountMinor: string;
  capturedMinor: string;
  refundedMinor: string;
  feeMinor: string;
  netMinor: string;
  currency: CurrencyCode;
  paymentMethod: PaymentMethodType;
  provider: ProviderCode;
  providerRef: string | null;
  status: PaymentStatus;
  captureMode: 'automatic' | 'manual';
  riskScore: number;
  riskLevel: RiskLevel;
  ledgerTransactionId: string | null;
  description: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface WalletRecord {
  id: string;
  merchantId: string;
  name: string;
  walletType: 'operating' | 'reserve' | 'escrow' | 'customer';
  currency: CurrencyCode;
  availableMinor: string;
  pendingMinor: string;
  reservedMinor: string;
  status: 'active' | 'frozen';
  ledgerAccountId: string;
  updatedAt: string;
}

export interface LedgerAccountRecord {
  id: string;
  merchantId: string;
  code: string;
  name: string;
  category: 'asset' | 'liability' | 'revenue' | 'expense' | 'equity';
  normalBalance: 'debit' | 'credit';
  currency: CurrencyCode;
  postedMinor: string;
  pendingMinor: string;
  availableMinor: string;
  disallowNegative: boolean;
  status: 'active' | 'archived';
}

export interface JournalEntryRecord {
  id: string;
  transactionId: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  accountCategory: 'asset' | 'liability' | 'revenue' | 'expense' | 'equity';
  direction: 'debit' | 'credit';
  amountMinor: string;
  currency: CurrencyCode;
  reference: string;
  createdAt: string;
}

export interface LedgerTransactionRecord {
  id: string;
  merchantId: string;
  idempotencyKey: string | null;
  reference: string;
  description: string;
  status: 'pending' | 'posted' | 'reversed';
  currency: CurrencyCode;
  totalDebitsMinor: string;
  totalCreditsMinor: string;
  balanced: boolean;
  reversesTransactionId: string | null;
  entries: JournalEntryRecord[];
  createdAt: string;
}

export interface RefundRecord {
  id: string;
  merchantId: string;
  paymentId: string;
  amountMinor: string;
  currency: CurrencyCode;
  reason: string;
  provider: ProviderCode;
  providerRef: string | null;
  status: RefundStatus;
  requestedAt: string;
  completedAt: string | null;
}

export interface SettlementRecordSummary {
  id: string;
  merchantId: string;
  provider: ProviderCode;
  grossMinor: string;
  feesMinor: string;
  adjustmentsMinor: string;
  netMinor: string;
  currency: CurrencyCode;
  bankReference: string;
  status: 'pending' | 'processing' | 'settled' | 'failed';
  settlementDate: string;
  createdAt: string;
}

export interface PayoutRecord {
  id: string;
  merchantId: string;
  beneficiaryId: string;
  beneficiaryName: string;
  accountMasked: string;
  amountMinor: string;
  currency: CurrencyCode;
  purpose: string;
  status: PayoutStatus;
  makerUserId: string;
  checkerUserId: string | null;
  utrReference: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface ReconciliationCaseRecord {
  id: string;
  merchantId: string;
  runId: string;
  paymentId: string | null;
  externalRef: string;
  internalAmountMinor: string | null;
  externalAmountMinor: string | null;
  internalFeeMinor: string | null;
  externalFeeMinor: string | null;
  currency: CurrencyCode;
  discrepancyType:
    | 'amount_mismatch'
    | 'fee_mismatch'
    | 'missing_internal'
    | 'missing_external'
    | 'duplicate_record'
    | 'status_mismatch';
  matchConfidence: number;
  matchEvidence: string[];
  aiSuggestion: string | null;
  status: 'open' | 'investigating' | 'escalated' | 'resolved' | 'rejected';
  assignedTo: string | null;
  notes: Array<{ author: string; text: string; createdAt: string }>;
  createdAt: string;
}

export interface RiskCaseRecord {
  id: string;
  merchantId: string;
  paymentId: string;
  customerId: string;
  customerName: string;
  amountMinor: string;
  currency: CurrencyCode;
  paymentMethod: PaymentMethodType;
  riskScore: number;
  riskLevel: RiskLevel;
  triggeredRules: string[];
  signals: Record<string, unknown>;
  mlScores: {
    isolationForest: number;
    logisticRegression: number;
    randomForest: number;
  };
  explanation: string;
  reviewStatus: 'pending_review' | 'approved' | 'declined' | 'escalated' | 'additional_review';
  assignedAnalyst: string | null;
  createdAt: string;
}

export interface ApiErrorBody {
  error: {
    type:
      | 'invalid_request_error'
      | 'authentication_error'
      | 'permission_error'
      | 'idempotency_error'
      | 'not_found_error'
      | 'conflict_error'
      | 'rate_limit_error'
      | 'provider_error'
      | 'api_error';
    code: string;
    message: string;
    param?: string;
    request_id: string;
    doc_url?: string;
  };
}
