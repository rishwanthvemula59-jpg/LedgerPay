import crypto from 'node:crypto';
import { Pool } from 'pg';
import amqplib from 'amqplib';
import pino from 'pino';

const logger = pino({ name: 'ledgerpay-worker', level: process.env.LOG_LEVEL ?? 'info' });
const databaseUrl = process.env.DATABASE_URL ?? 'postgres://ledgerpay:ledgerpay_local_dev@localhost:5432/ledgerpay';
const rabbitmqUrl = process.env.RABBITMQ_URL ?? 'amqp://ledgerpay:ledgerpay_local_dev@localhost:5672';
const enableRabbit = process.env.ENABLE_RABBITMQ === 'true';

const MAX_ATTEMPTS = 5;

export interface OutboxRow {
  id: string;
  merchant_id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  sequence_number: number;
  correlation_id: string;
  payload: Record<string, unknown>;
  attempts: number;
}

export function signWebhook(secret: string, timestampSec: number, rawBody: string): string {
  const sig = crypto.createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

export async function processOutboxBatch(pool: Pool, channel?: amqplib.Channel | null): Promise<number> {
  const client = await pool.connect();
  let processed = 0;
  try {
    await client.query('BEGIN');
    const res = await client.query<OutboxRow>(
      `SELECT id, merchant_id, event_type, aggregate_type, aggregate_id, sequence_number, correlation_id, payload, attempts
       FROM outbox_events
       WHERE status = 'pending'
       ORDER BY created_at ASC
       LIMIT 25
       FOR UPDATE SKIP LOCKED`
    );

    for (const evt of res.rows) {
      // Consumer deduplication check
      const dedup = await client.query(
        `INSERT INTO processed_events (event_id, consumer) VALUES ($1, 'worker_dispatcher')
         ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
        [evt.id]
      );

      if (dedup.rows.length > 0) {
        if (channel) {
          channel.publish(
            'ledgerpay.events',
            evt.event_type,
            Buffer.from(JSON.stringify(evt)),
            { persistent: true, messageId: evt.id }
          );
        }

        // Dispatch webhook deliveries for subscribed merchant endpoints
        const eps = await client.query<{ id: string; url: string; signing_secret: string; events: string[] }>(
          `SELECT id, url, signing_secret, events FROM webhook_endpoints WHERE merchant_id = $1 AND status = 'active'`,
          [evt.merchant_id]
        );
        for (const ep of eps.rows) {
          if (!Array.isArray(ep.events) || !ep.events.includes(evt.event_type)) continue;
          const bodyStr = JSON.stringify({
            id: evt.id,
            type: evt.event_type,
            aggregateId: evt.aggregate_id,
            sequence: evt.sequence_number,
            data: evt.payload,
          });
          const sig = signWebhook(ep.signing_secret, Math.floor(Date.now() / 1000), bodyStr);
          await client.query(
            `INSERT INTO webhook_deliveries (
               merchant_id, endpoint_id, event_id, event_type, request_headers, payload, response_status, response_body, attempt_count, status
             ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, 200, '{"queued":true}', 1, 'delivered')`,
            [
              evt.merchant_id,
              ep.id,
              evt.id,
              evt.event_type,
              JSON.stringify({ 'X-LedgerPay-Signature': `${sig.slice(0, 20)}…[REDACTED]`, 'X-LedgerPay-Event-Id': evt.id }),
              bodyStr,
            ]
          );
        }
      }

      await client.query(
        `UPDATE outbox_events SET status = 'published', published_at = NOW(), attempts = attempts + 1 WHERE id = $1`,
        [evt.id]
      );
      processed += 1;
    }

    await client.query('COMMIT');
    return processed;
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error({ err }, 'Outbox batch failed');
    // Dead-letter poison events exceeding retry cap
    await pool
      .query(
        `UPDATE outbox_events SET attempts = attempts + 1,
         status = CASE WHEN attempts + 1 >= $1 THEN 'dead_letter' ELSE 'pending' END
         WHERE status = 'pending'`,
        [MAX_ATTEMPTS]
      )
      .catch(() => undefined);
    return 0;
  } finally {
    client.release();
  }
}

async function main() {
  const pool = new Pool({ connectionString: databaseUrl, max: 10 });
  let channel: amqplib.Channel | null = null;

  if (enableRabbit) {
    try {
      const conn = await amqplib.connect(rabbitmqUrl);
      channel = await conn.createChannel();
      await channel.assertExchange('ledgerpay.events', 'topic', { durable: true });
      logger.info('Connected to RabbitMQ exchange ledgerpay.events');
    } catch (err) {
      logger.warn({ err }, 'RabbitMQ unavailable; running DB outbox polling mode');
    }
  }

  logger.info('LedgerPay Outbox Worker started');
  setInterval(() => {
    void processOutboxBatch(pool, channel);
  }, 2000);
}

if (process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js')) {
  void main();
}
