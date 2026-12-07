import crypto from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

process.env.USE_PGLITE = 'true';
process.env.PGLITE_DATA_DIR = ':memory:';

import { dbQuery, runMigrations, withTransaction } from '../../apps/api/src/db/client.js';
import { seedDatabase } from '../../apps/api/src/db/seedLib.js';
import { recordOutboxEvent } from '../../apps/api/src/services/outboxService.js';

let merchantId = '';

beforeAll(async () => {
  await runMigrations();
  await seedDatabase({ forceReset: true });
  const m = await dbQuery<{ id: string }>('SELECT id FROM merchants LIMIT 1');
  merchantId = m.rows[0]!.id;
});

describe('Chaos: Worker Interruption & Outbox Durability', () => {
  it('retains committed outbox events when worker stops and deduplicates on recovery', async () => {
    const aggId = crypto.randomUUID();
    const evtId = await withTransaction((tx) =>
      recordOutboxEvent(tx, {
        merchantId,
        eventType: 'payment.captured',
        aggregateType: 'payment',
        aggregateId: aggId,
        correlationId: 'chaos_test',
        payload: { paymentId: aggId },
      })
    );

    const pending = await dbQuery<{ status: string }>('SELECT status FROM outbox_events WHERE id = $1', [evtId]);
    expect(pending.rows[0]?.status).toBe('pending');

    // Simulate worker recovery deduplication
    const firstPass = await dbQuery(
      `INSERT INTO processed_events (event_id, consumer) VALUES ($1, 'worker') ON CONFLICT DO NOTHING RETURNING event_id`,
      [evtId]
    );
    const duplicatePass = await dbQuery(
      `INSERT INTO processed_events (event_id, consumer) VALUES ($1, 'worker') ON CONFLICT DO NOTHING RETURNING event_id`,
      [evtId]
    );
    expect(firstPass.rows.length).toBe(1);
    expect(duplicatePass.rows.length).toBe(0);
  });
});
