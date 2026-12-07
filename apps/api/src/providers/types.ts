import type { CurrencyCode, PaymentMethodType, ProviderCode } from '@ledgerpay/shared-types';

export interface ProviderCapabilities {
  code: ProviderCode;
  displayName: string;
  supportsManualCapture: boolean;
  supportsPartialRefund: boolean;
  supportedMethods: readonly PaymentMethodType[];
  feeBasisPoints: number;
}

export interface ProviderChargeInput {
  paymentId: string;
  amountMinor: string;
  currency: CurrencyCode;
  method: PaymentMethodType;
  captureMode: 'automatic' | 'manual';
  idempotencyKey: string;
  simulateBehavior?: 'success' | 'failure' | 'timeout' | 'delayed' | 'high_risk';
}

export interface ProviderChargeResult {
  outcome: 'captured' | 'authorized' | 'failed' | 'unknown';
  providerRef: string;
  latencyMs: number;
  failureCode?: string;
  failureMessage?: string;
  rawResponse: Record<string, unknown>;
}

export interface PaymentProviderAdapter {
  readonly capabilities: ProviderCapabilities;
  createPayment(input: ProviderChargeInput): Promise<ProviderChargeResult>;
  capturePayment(providerRef: string, amountMinor: string, currency: CurrencyCode): Promise<ProviderChargeResult>;
  refundPayment(
    providerRef: string,
    amountMinor: string,
    currency: CurrencyCode,
    simulateOutcome?: 'completed' | 'pending_provider' | 'failed'
  ): Promise<{ outcome: 'completed' | 'pending_provider' | 'failed'; providerRef: string; rawResponse: Record<string, unknown> }>;
  queryPaymentStatus(providerRef: string): Promise<{ outcome: 'captured' | 'failed'; providerRef: string; rawResponse: Record<string, unknown> }>;
}
