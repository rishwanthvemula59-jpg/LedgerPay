import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { dbQuery } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { httpRequestDurationMs, httpRequestsTotal } from '../lib/metrics.js';

export function telemetryMiddleware(req: Request, res: Response, next: NextFunction) {
  const start = performance.now();
  const correlationId = (req.headers['x-request-id'] as string | undefined) || `req_${crypto.randomUUID().slice(0, 12)}`;
  req.correlationId = correlationId;
  res.setHeader('X-Request-Id', correlationId);

  res.on('finish', () => {
    const durationMs = Math.round(performance.now() - start);
    const routeLabel = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
    const labels = { method: req.method, route: routeLabel, status: String(res.statusCode) };
    httpRequestsTotal.inc(labels);
    httpRequestDurationMs.observe(labels, durationMs);

    if (req.path.startsWith('/api/v1') && !req.path.startsWith('/api/v1/developers/logs')) {
      const redactedHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        const lk = k.toLowerCase();
        if (lk === 'authorization' || lk === 'cookie' || lk === 'x-api-key') {
          redactedHeaders[k] = '[REDACTED]';
        } else if (typeof v === 'string') {
          redactedHeaders[k] = v;
        }
      }
      void dbQuery(
        `INSERT INTO api_logs (merchant_id, request_id, method, path, status_code, duration_ms, environment, redacted_headers)
         VALUES ($1, $2, $3, $4, $5, $6, 'sandbox', $7::jsonb)`,
        [
          req.auth?.merchantId ?? null,
          correlationId,
          req.method,
          req.originalUrl.slice(0, 240),
          res.statusCode,
          durationMs,
          JSON.stringify(redactedHeaders),
        ]
      ).catch(() => undefined);
    }

    logger.info(
      {
        correlationId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs,
        merchantId: req.auth?.merchantId,
      },
      'HTTP request completed'
    );
  });

  next();
}
