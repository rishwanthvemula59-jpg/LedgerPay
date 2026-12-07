export type PaymentStatus =
  | 'created'
  | 'processing'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'unknown'
  | 'partially_refunded'
  | 'refunded'
  | 'cancelled';

export type RefundStatus = 'created' | 'processing' | 'pending_provider' | 'completed' | 'failed';

export type PayoutStatus =
  | 'pending_approval'
  | 'approved'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'rejected'
  | 'cancelled';

export type PaymentMethodType = 'upi' | 'card_credit' | 'card_debit' | 'netbanking' | 'wallet';

export type ProviderCode = 'mock_psp' | 'razorpay_test' | 'stripe_sandbox';

export type RiskLevel = 'normal' | 'elevated' | 'highest';

export const PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  created: ['processing', 'failed', 'cancelled'],
  processing: ['authorized', 'captured', 'failed', 'unknown'],
  authorized: ['captured', 'cancelled', 'failed', 'unknown'],
  captured: ['partially_refunded', 'refunded'],
  partially_refunded: ['partially_refunded', 'refunded'],
  refunded: [],
  failed: [],
  unknown: ['authorized', 'captured', 'failed'],
  cancelled: [],
};

export const REFUND_TRANSITIONS: Record<RefundStatus, RefundStatus[]> = {
  created: ['processing', 'pending_provider', 'completed', 'failed'],
  processing: ['pending_provider', 'completed', 'failed'],
  pending_provider: ['completed', 'failed'],
  completed: [],
  failed: [],
};

export const PAYOUT_TRANSITIONS: Record<PayoutStatus, PayoutStatus[]> = {
  pending_approval: ['approved', 'rejected', 'cancelled'],
  approved: ['processing', 'cancelled'],
  processing: ['completed', 'failed'],
  completed: [],
  failed: [],
  rejected: [],
  cancelled: [],
};

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  return PAYMENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionRefund(from: RefundStatus, to: RefundStatus): boolean {
  return REFUND_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionPayout(from: PayoutStatus, to: PayoutStatus): boolean {
  return PAYOUT_TRANSITIONS[from]?.includes(to) ?? false;
}
