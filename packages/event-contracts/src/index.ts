export const DOMAIN_EVENT_TYPES = [
  'payment.created',
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'payment.status_unknown',
  'refund.completed',
  'payout.completed',
  'ledger.transaction_posted',
  'wallet.balance_changed',
  'reconciliation.completed',
  'reconciliation.mismatch_detected',
  'risk.transaction_flagged',
] as const;

export type DomainEventType = (typeof DOMAIN_EVENT_TYPES)[number];

export interface DomainEventEnvelope<T = Record<string, unknown>> {
  eventId: string;
  eventType: DomainEventType;
  eventVersion: number;
  aggregateType: string;
  aggregateId: string;
  sequenceNumber: number;
  merchantId: string;
  correlationId: string;
  occurredAt: string;
  payload: T;
}
