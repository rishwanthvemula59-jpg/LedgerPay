import crypto from 'node:crypto';
import { Router } from 'express';
import type { AuthUser, MerchantSummary } from '@ledgerpay/shared-types';
import { signInSchema, signUpSchema } from '@ledgerpay/validation';
import { dbQuery, withTransaction } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import {
  hashPassword,
  sha256Hex,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '../lib/security.js';
import { ensureMerchantChartOfAccounts } from '../services/ledgerService.js';
import { createWallet } from '../services/walletService.js';
import { env } from '../config/env.js';

export const authRouter = Router();

async function buildAuthUser(userId: string): Promise<AuthUser> {
  const uRes = await dbQuery<{ id: string; email: string; full_name: string; email_verified: boolean }>(
    'SELECT id, email, full_name, email_verified FROM users WHERE id = $1',
    [userId]
  );
  const u = uRes.rows[0];
  if (!u) throw new AppError(404, 'not_found_error', 'user_not_found', 'User not found');

  const mRes = await dbQuery<{
    id: string;
    name: string;
    legal_name: string;
    business_category: string;
    default_currency: 'INR' | 'USD';
    environment: 'sandbox' | 'live';
    status: 'active' | 'onboarding' | 'suspended';
    role: MerchantSummary['role'];
  }>(
    `SELECT m.id, m.name, m.legal_name, m.business_category, m.default_currency, m.environment, m.status, mm.role
     FROM merchant_members mm
     JOIN merchants m ON m.id = mm.merchant_id
     WHERE mm.user_id = $1
     ORDER BY mm.created_at ASC`,
    [userId]
  );

  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    emailVerified: u.email_verified,
    merchants: mRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      legalName: r.legal_name,
      businessCategory: r.business_category,
      defaultCurrency: r.default_currency,
      environment: r.environment,
      status: r.status,
      role: r.role,
    })),
  };
}

async function issueTokens(userId: string, email: string, fullName: string) {
  const tokenId = crypto.randomUUID();
  const refreshToken = await signRefreshToken(userId, tokenId);
  const accessToken = await signAccessToken({ sub: userId, email, fullName });
  const expiresAt = new Date(Date.now() + env.jwtRefreshTtlSeconds * 1000).toISOString();

  await dbQuery(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)`,
    [tokenId, userId, sha256Hex(refreshToken), expiresAt]
  );

  return { accessToken, refreshToken };
}

authRouter.post('/login', async (req, res, next) => {
  try {
    const body = signInSchema.parse(req.body);
    const uRes = await dbQuery<{ id: string; email: string; full_name: string; password_hash: string }>(
      'SELECT id, email, full_name, password_hash FROM users WHERE LOWER(email) = LOWER($1)',
      [body.email]
    );
    const u = uRes.rows[0];
    if (!u || !(await verifyPassword(body.password, u.password_hash))) {
      throw new AppError(401, 'authentication_error', 'invalid_credentials', 'Invalid email or password');
    }
    const tokens = await issueTokens(u.id, u.email, u.full_name);
    const user = await buildAuthUser(u.id);
    res.json({ ...tokens, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/register', async (req, res, next) => {
  try {
    const body = signUpSchema.parse(req.body);
    const passwordHash = await hashPassword(body.password);

    const created = await withTransaction(async (tx) => {
      const existing = await tx.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [body.email]);
      if (existing.rows[0]) {
        throw new AppError(409, 'conflict_error', 'email_exists', 'An account with this email already exists');
      }

      const uIns = await tx.query<{ id: string }>(
        `INSERT INTO users (email, full_name, password_hash, email_verified)
         VALUES ($1, $2, $3, TRUE) RETURNING id`,
        [body.email.toLowerCase(), body.fullName, passwordHash]
      );
      const userId = uIns.rows[0]!.id;

      const mIns = await tx.query<{ id: string }>(
        `INSERT INTO merchants (name, legal_name, business_category, default_currency, environment, status)
         VALUES ($1, $2, 'E-Commerce & Retail', 'INR', 'sandbox', 'active') RETURNING id`,
        [body.businessName, `${body.businessName} Pvt Ltd`]
      );
      const merchantId = mIns.rows[0]!.id;

      await tx.query(
        `INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'merchant_owner')`,
        [merchantId, userId]
      );

      await ensureMerchantChartOfAccounts(tx, merchantId, 'INR');
      await createWallet(tx, {
        merchantId,
        name: 'Primary Operating Wallet',
        walletType: 'operating',
        currency: 'INR',
      });
      await createWallet(tx, {
        merchantId,
        name: 'Settlement Reserve Wallet',
        walletType: 'reserve',
        currency: 'INR',
      });

      return { userId };
    });

    const tokens = await issueTokens(created.userId, body.email.toLowerCase(), body.fullName);
    const user = await buildAuthUser(created.userId);
    res.status(201).json({ ...tokens, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const refreshToken = String(req.body?.refreshToken ?? '');
    if (!refreshToken) {
      throw new AppError(401, 'authentication_error', 'missing_refresh_token', 'Refresh token required');
    }
    const decoded = await verifyRefreshToken(refreshToken);
    const hash = sha256Hex(refreshToken);
    const rowRes = await dbQuery<{ id: string; revoked_at: string | null; expires_at: string }>(
      'SELECT id, revoked_at, expires_at FROM refresh_tokens WHERE id = $1 AND token_hash = $2',
      [decoded.jti, hash]
    );
    const row = rowRes.rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at).getTime() < Date.now()) {
      throw new AppError(401, 'authentication_error', 'refresh_revoked', 'Refresh token expired or revoked');
    }

    // Rotate refresh token
    await dbQuery('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [row.id]);
    const user = await buildAuthUser(decoded.userId);
    const tokens = await issueTokens(user.id, user.email, user.fullName);
    res.json({ ...tokens, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const refreshToken = String(req.body?.refreshToken ?? '');
    if (refreshToken) {
      await dbQuery('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1', [sha256Hex(refreshToken)]);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', (_req, res) => {
  res.json({ ok: true, message: 'If an account exists, sandbox reset instructions were prepared.' });
});

authRouter.post('/reset-password', (_req, res) => {
  res.json({ ok: true });
});
