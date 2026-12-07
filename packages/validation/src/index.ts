import { z } from 'zod';

export const currencySchema = z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD']);

export const positiveMinorAmountSchema = z.union([
  z.number().int().positive(),
  z.string().regex(/^[1-9]\d*$/, 'Must be a positive integer minor unit string'),
]);

export const paymentMethodSchema = z.enum([
  'upi',
  'card_credit',
  'card_debit',
  'netbanking',
  'wallet',
]);

export const providerCodeSchema = z.enum(['mock_psp', 'razorpay_test', 'stripe_sandbox']);

export const signInSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const signUpSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  businessName: z.string().min(2).max(120),
});

export const createOrderSchema = z.object({
  amountMinor: positiveMinorAmountSchema,
  currency: currencySchema.default('INR'),
  receipt: z.string().min(1).max(64),
  customerId: z.string().uuid().optional(),
  notes: z.record(z.string(), z.unknown()).optional(),
});

export const createPaymentSchema = z.object({
  orderId: z.string().uuid().optional(),
  customerId: z.string().uuid(),
  amountMinor: positiveMinorAmountSchema,
  currency: currencySchema.default('INR'),
  paymentMethod: paymentMethodSchema,
  provider: providerCodeSchema.default('mock_psp'),
  captureMode: z.enum(['automatic', 'manual']).default('automatic'),
  description: z.string().max(240).optional(),
  simulateBehavior: z
    .enum(['success', 'failure', 'timeout', 'delayed', 'high_risk'])
    .optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const createRefundSchema = z.object({
  paymentId: z.string().uuid(),
  amountMinor: positiveMinorAmountSchema,
  reason: z.string().min(3).max(240),
  simulateOutcome: z.enum(['completed', 'pending_provider', 'failed']).optional(),
});

export const createPaymentLinkSchema = z.object({
  amountMinor: positiveMinorAmountSchema,
  currency: currencySchema.default('INR'),
  description: z.string().min(3).max(240),
  customerId: z.string().uuid().optional(),
  allowPartial: z.boolean().default(false),
  expiresAt: z.string().datetime().optional(),
});

export const walletTransferSchema = z.object({
  sourceWalletId: z.string().uuid(),
  destinationWalletId: z.string().uuid(),
  amountMinor: positiveMinorAmountSchema,
  currency: currencySchema.default('INR'),
  reference: z.string().min(2).max(100),
  description: z.string().max(240).optional(),
});

export const createPayoutSchema = z.object({
  beneficiaryId: z.string().uuid(),
  amountMinor: positiveMinorAmountSchema,
  currency: currencySchema.default('INR'),
  purpose: z.string().min(3).max(160),
});

export const createBeneficiarySchema = z.object({
  name: z.string().min(2).max(120),
  bankName: z.string().min(2).max(120),
  ifscCode: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid synthetic IFSC format'),
  accountLast4: z.string().regex(/^\d{4}$/, 'Provide synthetic last 4 digits only'),
  accountType: z.enum(['current', 'savings']).default('current'),
});

export const createJournalAdjustmentSchema = z.object({
  reference: z.string().min(3).max(80),
  description: z.string().min(5).max(240),
  currency: currencySchema.default('INR'),
  reversesTransactionId: z.string().uuid().optional(),
  entries: z
    .array(
      z.object({
        accountId: z.string().uuid(),
        direction: z.enum(['debit', 'credit']),
        amountMinor: positiveMinorAmountSchema,
      })
    )
    .min(2),
});

export const createRiskRuleSchema = z.object({
  name: z.string().min(3).max(120),
  field: z.enum([
    'amount_minor',
    'velocity_1h',
    'failed_attempts_24h',
    'new_device',
    'payment_method',
    'risk_score',
  ]),
  operator: z.enum(['gt', 'gte', 'lt', 'eq', 'neq', 'in']),
  threshold: z.string().min(1).max(120),
  action: z.enum(['allow', 'block', 'review', 'step_up']),
  priority: z.number().int().min(1).max(1000).default(100),
  enabled: z.boolean().default(true),
});

export const createWebhookEndpointSchema = z.object({
  url: z.string().url(),
  description: z.string().max(200).optional(),
  events: z.array(z.string().min(1)).min(1),
});

export const createApiKeySchema = z.object({
  name: z.string().min(2).max(80),
  environment: z.enum(['sandbox', 'live']).default('sandbox'),
  scopes: z.array(z.string().min(1)).min(1),
});
