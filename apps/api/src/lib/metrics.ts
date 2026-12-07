import client from 'prom-client';

export const register = new client.Registry();
client.collectDefaultMetrics({ register, prefix: 'ledgerpay_' });

export const httpRequestsTotal = new client.Counter({
  name: 'ledgerpay_http_requests_total',
  help: 'Total HTTP requests processed',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [register],
});

export const httpRequestDurationMs = new client.Histogram({
  name: 'ledgerpay_http_request_duration_ms',
  help: 'HTTP request latency in milliseconds',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [5, 15, 30, 60, 120, 250, 500, 1000, 2500],
  registers: [register],
});

export const ledgerPostingsTotal = new client.Counter({
  name: 'ledgerpay_ledger_postings_total',
  help: 'Double-entry ledger postings executed',
  labelNames: ['currency', 'status'] as const,
  registers: [register],
});

export const paymentTransitionsTotal = new client.Counter({
  name: 'ledgerpay_payment_transitions_total',
  help: 'Payment state machine transitions',
  labelNames: ['to_status', 'provider'] as const,
  registers: [register],
});

export const outboxPendingGauge = new client.Gauge({
  name: 'ledgerpay_outbox_pending_events',
  help: 'Pending transactional outbox events',
  registers: [register],
});
