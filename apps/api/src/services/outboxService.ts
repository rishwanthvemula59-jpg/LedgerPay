import type { DomainEventType } from '@ledgerpay/event-contracts';
import type { DbExecutor } from '../db/client.js';

export async function recordOutboxEvent(
  tx: DbExecutor,
  input: {
    merchantId: string;
    eventType: DomainEventType;
    aggregateType: string;
    aggregateId: string;
    correlationId: string;
    payload: Record<string, unknown>;
  }
): Promise<string> {
  const seqRes = await tx.query<{ max_seq: number | null }>(
    'SELECT MAX(sequence_number) AS max_seq FROM outbox_events WHERE aggregate_id = $1',
    [input.aggregateId]
  );
  const nextSeq = Number(seqRes.rows[0]?.max_seq ?? 0) + 1;

  const res = await tx.query<{ id: string }>(
    `INSERT INTO outbox_events (
       merchant_id, event_type, event_version, aggregate_type, aggregate_id, sequence_number, correlation_id, payload, status
     ) VALUES ($1, $2, 1, $3, $4, $5, $6, $7::jsonb, 'pending')
     RETURNING id`,
    [
      input.merchantId,
      input.eventType,
      input.aggregateType,
      input.aggregateId,
      nextSeq,
      input.correlationId,
      JSON.stringify(input.payload),
    ]
  );
  return res.rows[0]!.id;
}
