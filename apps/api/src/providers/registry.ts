import type { ProviderCode } from '@ledgerpay/shared-types';
import { MockPspAdapter } from './mockPsp.js';
import { RazorpayTestAdapter, StripeSandboxAdapter } from './otherProviders.js';
import type { PaymentProviderAdapter } from './types.js';

const adapters: Record<ProviderCode, PaymentProviderAdapter> = {
  mock_psp: new MockPspAdapter(),
  razorpay_test: new RazorpayTestAdapter(),
  stripe_sandbox: new StripeSandboxAdapter(),
};

export function getProviderAdapter(code: ProviderCode): PaymentProviderAdapter {
  return adapters[code] ?? adapters.mock_psp;
}
