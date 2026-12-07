import type { PaymentRecord, RefundRecord } from '@ledgerpay/shared-types';

export interface LedgerPayClientOptions {
  baseUrl: string;
  apiKey: string;
  merchantId?: string;
}

export class LedgerPayClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly merchantId?: string;

  constructor(options: LedgerPayClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.apiKey = options.apiKey;
    this.merchantId = options.merchantId;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    idempotencyKey?: string
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (this.merchantId) {
      headers['X-Merchant-Id'] = this.merchantId;
    }
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as T & { error?: { message: string } };
    if (!res.ok) {
      throw new Error(json.error?.message ?? `LedgerPay API error (${res.status})`);
    }
    return json;
  }

  createPayment(
    input: {
      customerId: string;
      amountMinor: string;
      currency?: string;
      paymentMethod: string;
      provider?: string;
      captureMode?: 'automatic' | 'manual';
      description?: string;
    },
    idempotencyKey: string
  ): Promise<{ data: PaymentRecord }> {
    return this.request('POST', '/payments', input, idempotencyKey);
  }

  capturePayment(paymentId: string, idempotencyKey: string): Promise<{ data: PaymentRecord }> {
    return this.request('POST', `/payments/${paymentId}/capture`, {}, idempotencyKey);
  }

  createRefund(
    input: { paymentId: string; amountMinor: string; reason: string },
    idempotencyKey: string
  ): Promise<{ data: RefundRecord }> {
    return this.request('POST', '/refunds', input, idempotencyKey);
  }
}
