import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '@ledgerpay/shared-types';
import { logger } from './logger.js';

export class AppError extends Error {
  readonly status: number;
  readonly type: ApiErrorBody['error']['type'];
  readonly code: string;
  readonly param?: string;

  constructor(
    status: number,
    type: ApiErrorBody['error']['type'],
    code: string,
    message: string,
    param?: string
  ) {
    super(message);
    this.status = status;
    this.type = type;
    this.code = code;
    this.param = param;
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.correlationId ?? (req.headers['x-request-id'] as string | undefined) ?? 'req_unknown';

  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: {
        type: err.type,
        code: err.code,
        message: err.message,
        param: err.param,
        request_id: requestId,
        doc_url: `/app/developers/docs#${err.code}`,
      },
    });
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    return res.status(400).json({
      error: {
        type: 'invalid_request_error',
        code: 'validation_failed',
        message: first?.message ?? 'Invalid request payload',
        param: first?.path.join('.'),
        request_id: requestId,
      },
    });
  }

  const pgCode = (err as { code?: string; message?: string })?.code;
  if (pgCode === '23505') {
    return res.status(409).json({
      error: {
        type: 'conflict_error',
        code: 'unique_constraint_violation',
        message: 'Duplicate resource or conflicting reference',
        request_id: requestId,
      },
    });
  }

  const msg = err instanceof Error ? err.message : 'Internal server error';
  if (msg.includes('Unbalanced ledger transaction') || msg.includes('Journal entry amount')) {
    return res.status(400).json({
      error: {
        type: 'invalid_request_error',
        code: 'unbalanced_ledger_transaction',
        message: msg,
        request_id: requestId,
      },
    });
  }
  if (msg.includes('Insufficient balance invariant')) {
    return res.status(409).json({
      error: {
        type: 'conflict_error',
        code: 'insufficient_balance',
        message: msg,
        request_id: requestId,
      },
    });
  }

  logger.error({ err, requestId, path: req.path }, 'Unhandled API error');
  return res.status(500).json({
    error: {
      type: 'api_error',
      code: 'internal_error',
      message: 'An unexpected internal error occurred.',
      request_id: requestId,
    },
  });
}
