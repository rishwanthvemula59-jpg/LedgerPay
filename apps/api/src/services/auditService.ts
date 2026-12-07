import type { DbExecutor } from '../db/client.js';

export async function writeAuditLog(
  tx: DbExecutor,
  input: {
    merchantId: string;
    actorUserId?: string | null;
    actorEmail: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    correlationId: string;
    details?: Record<string, unknown>;
  }
) {
  await tx.query(
    `INSERT INTO audit_logs (
       merchant_id, actor_user_id, actor_email, actor_role, action, resource_type, resource_id, correlation_id, details
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      input.merchantId,
      input.actorUserId ?? null,
      input.actorEmail,
      input.actorRole,
      input.action,
      input.resourceType,
      input.resourceId,
      input.correlationId,
      JSON.stringify(input.details ?? {}),
    ]
  );
}
