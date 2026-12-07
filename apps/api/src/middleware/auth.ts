import type { NextFunction, Request, Response } from 'express';
import { hasPermission, type Permission, type RoleName } from '@ledgerpay/shared-types';
import { dbQuery } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { hashApiKeySecret, verifyAccessToken, type AuthContext } from '../lib/security.js';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      correlationId?: string;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'authentication_error', 'missing_token', 'Authorization Bearer token is required');
    }
    const token = authHeader.slice(7).trim();

    if (token.startsWith('lp_test_') || token.startsWith('lp_live_')) {
      if (token.startsWith('lp_live_')) {
        throw new AppError(403, 'authentication_error', 'live_keys_disabled', 'Live API keys are disabled in Sandbox');
      }
      const secretHash = hashApiKeySecret(token);
      const keyRes = await dbQuery<{ merchant_id: string; status: string }>(
        `SELECT merchant_id, status FROM api_keys WHERE secret_hash = $1`,
        [secretHash]
      );
      const keyRow = keyRes.rows[0];
      if (!keyRow || keyRow.status !== 'active') {
        throw new AppError(401, 'authentication_error', 'invalid_api_key', 'Invalid or revoked API key');
      }
      await dbQuery('UPDATE api_keys SET last_used_at = NOW() WHERE secret_hash = $1', [secretHash]);
      req.auth = {
        userId: 'api_key',
        email: 'api-key@ledgerpay.sandbox',
        fullName: 'API Key Client',
        merchantId: keyRow.merchant_id,
        role: 'developer',
        authType: 'api_key',
      };
      return next();
    }

    const claims = await verifyAccessToken(token);
    const requestedMerchant = (req.headers['x-merchant-id'] as string | undefined)?.trim();

    let membership: { merchant_id: string; role: RoleName } | undefined;
    if (requestedMerchant) {
      const mRes = await dbQuery<{ merchant_id: string; role: RoleName }>(
        'SELECT merchant_id, role FROM merchant_members WHERE user_id = $1 AND merchant_id = $2',
        [claims.sub, requestedMerchant]
      );
      membership = mRes.rows[0];
      if (!membership) {
        throw new AppError(
          403,
          'permission_error',
          'tenant_access_denied',
          'You do not belong to the requested merchant workspace'
        );
      }
    } else {
      const mRes = await dbQuery<{ merchant_id: string; role: RoleName }>(
        'SELECT merchant_id, role FROM merchant_members WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
        [claims.sub]
      );
      membership = mRes.rows[0];
      if (!membership) {
        throw new AppError(403, 'permission_error', 'no_workspace', 'User is not assigned to any merchant workspace');
      }
    }

    req.auth = {
      userId: claims.sub,
      email: claims.email,
      fullName: claims.fullName,
      merchantId: membership.merchant_id,
      role: membership.role,
      authType: 'jwt',
    };
    return next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError(401, 'authentication_error', 'invalid_token', 'Invalid or expired authentication token'));
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, 'authentication_error', 'unauthenticated', 'Authentication required'));
    }
    if (!hasPermission(req.auth.role, permission)) {
      return next(
        new AppError(
          403,
          'permission_error',
          'forbidden',
          `Role '${req.auth.role}' lacks permission '${permission}'`
        )
      );
    }
    return next();
  };
}
