import crypto from 'node:crypto';
import type { CurrencyCode } from '@ledgerpay/shared-types';
import { env } from '../config/env.js';
import type { PaymentProviderAdapter, ProviderChargeInput, ProviderChargeResult } from './types.js';

export class RazorpayTestAdapter implements PaymentProviderAdapter {
  readonly capabilities = {
    code: 'razorpay_test' as const,
    displayName: 'Razorpay Test Mode Adapter',
    supportsManualCapture: true,
    supportsPartialRefund: true,
    supportedMethods: ['upi', 'card_credit', 'card_debit', 'netbanking', 'wallet'] as const,
    feeBasisPoints: 200,
  };

  async createPayment(input: ProviderChargeInput): Promise<ProviderChargeResult> {
    if (env.enableLiveProviders) {
      throw new Error('Live provider credentials are prohibited in Sandbox build');
    }
    const ref = `pay_test_${crypto.randomBytes(6).toString('hex')}`;
    if (input.simulateBehavior === 'timeout') {
      return {
        outcome: 'unknown',
        providerRef: ref,
        latencyMs: 3900,
        failureCode: 'GATEWAY_TIMEOUT',
        failureMessage: 'Razorpay test gateway timeout simulation.',
        rawResponse: { adapter: 'razorpay_test', id: ref, status: 'unknown' },
      };
    }
    if (input.simulateBehavior === 'failure') {
      return {
        outcome: 'failed',
        providerRef: ref,
        latencyMs: 140,
        failureCode: 'BAD_REQUEST_ERROR',
        failureMessage: 'Simulated payment failure in Razorpay Test Mode.',
        rawResponse: { adapter: 'razorpay_test', id: ref, status: 'failed' },
      };
    }
    const outcome = input.captureMode === 'manual' ? 'authorized' : 'captured';
    return {
      outcome,
      providerRef: ref,
      latencyMs: 135,
      rawResponse: { adapter: 'razorpay_test', id: ref, status: outcome, currency: input.currency },
    };
  }

  async capturePayment(providerRef: string, amountMinor: string, currency: CurrencyCode): Promise<ProviderChargeResult> {
    return {
      outcome: 'captured',
      providerRef,
      latencyMs: 110,
      rawResponse: { adapter: 'razorpay_test', id: providerRef, status: 'captured', amountMinor, currency },
    };
  }

  async refundPayment(
    providerRef: string,
    amountMinor: string,
    currency: CurrencyCode,
    simulateOutcome: 'completed' | 'pending_provider' | 'failed' = 'completed'
  ) {
    const ref = `rfnd_test_${crypto.randomBytes(6).toString('hex')}`;
    return {
      outcome: simulateOutcome,
      providerRef: ref,
      rawResponse: { adapter: 'razorpay_test', id: ref, payment_id: providerRef, amountMinor, currency, status: simulateOutcome },
    };
  }

  async queryPaymentStatus(providerRef: string) {
    return {
      outcome: 'captured' as const,
      providerRef,
      rawResponse: { adapter: 'razorpay_test', id: providerRef, status: 'captured' },
    };
  }
}

export class StripeSandboxAdapter implements PaymentProviderAdapter {
  readonly capabilities = {
    code: 'stripe_sandbox' as const,
    displayName: 'Stripe Sandbox Adapter',
    supportsManualCapture: true,
    supportsPartialRefund: true,
    supportedMethods: ['card_credit', 'card_debit', 'wallet'] as const,
    feeBasisPoints: 290,
  };

  async createPayment(input: ProviderChargeInput): Promise<ProviderChargeResult> {
    const ref = `pi_sandbox_${crypto.randomBytes(6).toString('hex')}`;
    if (input.simulateBehavior === 'timeout') {
      return {
        outcome: 'unknown',
        providerRef: ref,
        latencyMs: 4100,
        failureCode: 'api_connection_error',
        failureMessage: 'Stripe sandbox network timeout simulation.',
        rawResponse: { adapter: 'stripe_sandbox', id: ref, status: 'processing' },
      };
    }
    if (input.simulateBehavior === 'failure') {
      return {
        outcome: 'failed',
        providerRef: ref,
        latencyMs: 160,
        failureCode: 'card_declined',
        failureMessage: 'Simulated card_declined in Stripe Sandbox.',
        rawResponse: { adapter: 'stripe_sandbox', id: ref, status: 'requires_payment_method' },
      };
    }
    const outcome = input.captureMode === 'manual' ? 'authorized' : 'captured';
    return {
      outcome,
      providerRef: ref,
      latencyMs: 150,
      rawResponse: {
        adapter: 'stripe_sandbox',
        id: ref,
        status: outcome === 'authorized' ? 'requires_capture' : 'succeeded',
        idempotencyKey: input.idempotencyKey,
      },
    };
  }

  async capturePayment(providerRef: string, amountMinor: string, currency: CurrencyCode): Promise<ProviderChargeResult> {
    return {
      outcome: 'captured',
      providerRef,
      latencyMs: 120,
      rawResponse: { adapter: 'stripe_sandbox', id: providerRef, status: 'succeeded', amountMinor, currency },
    };
  }

  async refundPayment(
    providerRef: string,
    amountMinor: string,
    currency: CurrencyCode,
    simulateOutcome: 'completed' | 'pending_provider' | 'failed' = 'completed'
  ) {
    const ref = `re_sandbox_${crypto.randomBytes(6).toString('hex')}`;
    return {
      outcome: simulateOutcome,
      providerRef: ref,
      rawResponse: { adapter: 'stripe_sandbox', id: ref, payment_intent: providerRef, amountMinor, currency, status: simulateOutcome },
    };
  }

  async queryPaymentStatus(providerRef: string) {
    return {
      outcome: 'captured' as const,
      providerRef,
      rawResponse: { adapter: 'stripe_sandbox', id: providerRef, status: 'succeeded' },
    };
  }
}
