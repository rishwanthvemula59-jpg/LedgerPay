import crypto from 'node:crypto';
import type { CurrencyCode } from '@ledgerpay/shared-types';
import type { PaymentProviderAdapter, ProviderChargeInput, ProviderChargeResult } from './types.js';

export class MockPspAdapter implements PaymentProviderAdapter {
  readonly capabilities = {
    code: 'mock_psp' as const,
    displayName: 'LedgerPay Mock PSP (Fault Simulator)',
    supportsManualCapture: true,
    supportsPartialRefund: true,
    supportedMethods: ['upi', 'card_credit', 'card_debit', 'netbanking', 'wallet'] as const,
    feeBasisPoints: 185,
  };

  async createPayment(input: ProviderChargeInput): Promise<ProviderChargeResult> {
    const ref = `mpsp_${crypto.randomBytes(8).toString('hex')}`;
    const behavior = input.simulateBehavior ?? 'success';

    if (behavior === 'timeout') {
      return {
        outcome: 'unknown',
        providerRef: ref,
        latencyMs: 4200,
        failureCode: 'gateway_timeout',
        failureMessage: 'Upstream acquirer timed out prior to final confirmation.',
        rawResponse: { psp: 'mock_psp', status: 'timeout', providerRef: ref, idempotencyKey: input.idempotencyKey },
      };
    }

    if (behavior === 'failure') {
      return {
        outcome: 'failed',
        providerRef: ref,
        latencyMs: 185,
        failureCode: 'issuer_declined',
        failureMessage: 'Simulated issuer decline (do_not_honor).',
        rawResponse: { psp: 'mock_psp', status: 'declined', code: 'do_not_honor', providerRef: ref },
      };
    }

    const supportsManual =
      this.capabilities.supportsManualCapture &&
      (input.method === 'card_credit' || input.method === 'card_debit' || input.captureMode === 'manual');
    const outcome = input.captureMode === 'manual' && supportsManual ? 'authorized' : 'captured';

    return {
      outcome,
      providerRef: ref,
      latencyMs: behavior === 'delayed' ? 680 : 112,
      rawResponse: {
        psp: 'mock_psp',
        status: outcome,
        providerRef: ref,
        amountMinor: input.amountMinor,
        currency: input.currency,
        idempotencyKey: input.idempotencyKey,
      },
    };
  }

  async capturePayment(providerRef: string, amountMinor: string, currency: CurrencyCode): Promise<ProviderChargeResult> {
    return {
      outcome: 'captured',
      providerRef,
      latencyMs: 95,
      rawResponse: { psp: 'mock_psp', action: 'capture', status: 'captured', amountMinor, currency, providerRef },
    };
  }

  async refundPayment(
    providerRef: string,
    amountMinor: string,
    currency: CurrencyCode,
    simulateOutcome: 'completed' | 'pending_provider' | 'failed' = 'completed'
  ) {
    const ref = `mref_${crypto.randomBytes(7).toString('hex')}`;
    return {
      outcome: simulateOutcome,
      providerRef: ref,
      rawResponse: {
        psp: 'mock_psp',
        originalRef: providerRef,
        refundRef: ref,
        amountMinor,
        currency,
        status: simulateOutcome,
      },
    };
  }

  async queryPaymentStatus(providerRef: string) {
    return {
      outcome: 'captured' as const,
      providerRef,
      rawResponse: {
        psp: 'mock_psp',
        providerRef,
        reconciledStatus: 'captured',
        resolvedAt: new Date().toISOString(),
      },
    };
  }
}
