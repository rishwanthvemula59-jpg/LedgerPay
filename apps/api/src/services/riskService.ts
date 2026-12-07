import type { RiskLevel } from '@ledgerpay/shared-types';
import type { DbExecutor } from '../db/client.js';
import { env } from '../config/env.js';
import { recordOutboxEvent } from './outboxService.js';

interface RiskEvaluationInput {
  merchantId: string;
  paymentId: string;
  customerId: string;
  amountMinor: bigint;
  paymentMethod: string;
  simulateBehavior?: string;
  correlationId: string;
}

export interface RiskEvaluationOutput {
  score: number;
  level: RiskLevel;
  triggeredRules: string[];
  signals: Record<string, unknown>;
  mlScores: {
    isolationForest: number;
    logisticRegression: number;
    randomForest: number;
  };
  explanation: string;
  blockRecommended: boolean;
}

function compareRule(actual: number | boolean | string, op: string, threshold: string): boolean {
  if (typeof actual === 'boolean') {
    return op === 'eq' ? String(actual) === threshold : String(actual) !== threshold;
  }
  if (typeof actual === 'number') {
    const t = Number(threshold);
    if (op === 'gt') return actual > t;
    if (op === 'gte') return actual >= t;
    if (op === 'lt') return actual < t;
    if (op === 'eq') return actual === t;
    if (op === 'neq') return actual !== t;
  }
  return op === 'eq' ? String(actual) === threshold : String(actual) !== threshold;
}

export async function evaluatePaymentRisk(
  tx: DbExecutor,
  input: RiskEvaluationInput
): Promise<RiskEvaluationOutput> {
  const velRes = await tx.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM payments
     WHERE merchant_id = $1 AND customer_id = $2 AND created_at > NOW() - INTERVAL '1 hour'`,
    [input.merchantId, input.customerId]
  );
  const failRes = await tx.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM payments
     WHERE merchant_id = $1 AND customer_id = $2 AND status = 'failed' AND created_at > NOW() - INTERVAL '24 hours'`,
    [input.merchantId, input.customerId]
  );

  const velocity1h = Number(velRes.rows[0]?.cnt ?? 0);
  const failedAttempts24h = Number(failRes.rows[0]?.cnt ?? 0);
  const newDevice = input.simulateBehavior === 'high_risk';

  const signals: Record<string, unknown> = {
    amount_minor: Number(input.amountMinor),
    velocity_1h: velocity1h,
    failed_attempts_24h: failedAttempts24h,
    new_device: newDevice,
    payment_method: input.paymentMethod,
  };

  let baseScore = 12;
  if (input.amountMinor >= 5_000_000n) baseScore += 32;
  else if (input.amountMinor >= 1_000_000n) baseScore += 15;
  if (velocity1h >= 5) baseScore += 22;
  if (failedAttempts24h >= 2) baseScore += 20;
  if (newDevice) baseScore += 38;

  // Query Python FastAPI Risk Engine if reachable; otherwise use deterministic heuristic ensemble
  let mlScores = {
    isolationForest: Math.min(0.99, Number((baseScore / 100).toFixed(2))),
    logisticRegression: Math.min(0.99, Number(((baseScore + 4) / 105).toFixed(2))),
    randomForest: Math.min(0.99, Number(((baseScore + 2) / 102).toFixed(2))),
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 350);
    const resp = await fetch(`${env.riskEngineUrl}/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount_minor: Number(input.amountMinor),
        velocity_1h: velocity1h,
        failed_attempts_24h: failedAttempts24h,
        new_device: newDevice,
        payment_method: input.paymentMethod,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (resp.ok) {
      const ml = (await resp.json()) as {
        isolation_forest: number;
        logistic_regression: number;
        random_forest: number;
        composite_score: number;
      };
      mlScores = {
        isolationForest: ml.isolation_forest,
        logisticRegression: ml.logistic_regression,
        randomForest: ml.random_forest,
      };
      baseScore = Math.max(baseScore, Math.min(99, Math.round(ml.composite_score)));
    }
  } catch {
    // Python FastAPI risk service optional in lightweight mode
  }

  const rulesRes = await tx.query<{
    name: string;
    field: string;
    operator: string;
    threshold: string;
    action: string;
  }>(
    `SELECT name, field, operator, threshold, action
     FROM risk_rules
     WHERE merchant_id = $1 AND enabled = TRUE
     ORDER BY priority ASC`,
    [input.merchantId]
  );

  const triggeredRules: string[] = [];
  let blockRecommended = false;
  let forceReview = false;
  let explicitAllow = false;

  for (const rule of rulesRes.rows) {
    const val = rule.field === 'risk_score' ? baseScore : (signals[rule.field] as number | boolean | string);
    if (val !== undefined && compareRule(val, rule.operator, rule.threshold)) {
      triggeredRules.push(`${rule.name} (${rule.action})`);
      if (rule.action === 'allow') explicitAllow = true;
      if (rule.action === 'block' && !explicitAllow) blockRecommended = true;
      if (rule.action === 'review') forceReview = true;
    }
  }

  const finalScore = Math.max(0, Math.min(99, baseScore));
  const level: RiskLevel =
    finalScore >= 75 || blockRecommended
      ? 'highest'
      : finalScore >= 40 || forceReview
        ? 'elevated'
        : 'normal';

  const explanationParts: string[] = [];
  if (input.amountMinor >= 5_000_000n) explanationParts.push('High transaction value relative to baseline.');
  if (velocity1h >= 5) explanationParts.push(`Elevated 1-hour customer velocity (${velocity1h} attempts).`);
  if (failedAttempts24h >= 2) explanationParts.push(`Prior failed attempts in 24h (${failedAttempts24h}).`);
  if (newDevice) explanationParts.push('Unrecognized device/session fingerprint signal flagged.');
  if (triggeredRules.length > 0) explanationParts.push(`Triggered deterministic rules: ${triggeredRules.join(', ')}.`);
  if (explanationParts.length === 0) {
    explanationParts.push('Transaction matches normal baseline behavior with no rule triggers.');
  }

  const explanation = explanationParts.join(' ');

  await tx.query(
    `INSERT INTO risk_scores (payment_id, merchant_id, score, risk_level, triggered_rules, signals, ml_scores, explanation)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8)
     ON CONFLICT (payment_id) DO NOTHING`,
    [
      input.paymentId,
      input.merchantId,
      finalScore,
      level,
      JSON.stringify(triggeredRules),
      JSON.stringify(signals),
      JSON.stringify(mlScores),
      explanation,
    ]
  );

  if (level === 'elevated' || level === 'highest') {
    await tx.query(
      `INSERT INTO risk_cases (merchant_id, payment_id, customer_id, risk_score, risk_level, review_status)
       VALUES ($1, $2, $3, $4, $5, 'pending_review')
       ON CONFLICT (payment_id) DO NOTHING`,
      [input.merchantId, input.paymentId, input.customerId, finalScore, level]
    );
    await recordOutboxEvent(tx, {
      merchantId: input.merchantId,
      eventType: 'risk.transaction_flagged',
      aggregateType: 'payment',
      aggregateId: input.paymentId,
      correlationId: input.correlationId,
      payload: { paymentId: input.paymentId, riskScore: finalScore, riskLevel: level, triggeredRules },
    });
  }

  return {
    score: finalScore,
    level,
    triggeredRules,
    signals,
    mlScores,
    explanation,
    blockRecommended,
  };
}
