import crypto from 'node:crypto';
import net from 'node:net';
import { argon2id, argon2Verify } from 'hash-wasm';
import { SignJWT, jwtVerify } from 'jose';
import type { RoleName } from '@ledgerpay/shared-types';
import { env } from '../config/env.js';

const accessSecret = new TextEncoder().encode(env.jwtAccessSecret);
const refreshSecret = new TextEncoder().encode(env.jwtRefreshSecret);

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return argon2id({
    password,
    salt,
    parallelism: 1,
    iterations: 2,
    memorySize: 16384,
    hashLength: 32,
    outputType: 'encoded',
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return argon2Verify({ password, hash });
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hashApiKeySecret(secret: string): string {
  return crypto.createHmac('sha256', env.apiKeyPepper).update(secret).digest('hex');
}

export interface AccessTokenClaims {
  sub: string;
  email: string;
  fullName: string;
}

export async function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({ email: claims.email, fullName: claims.fullName })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${env.jwtAccessTtlSeconds}s`)
    .sign(accessSecret);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const { payload } = await jwtVerify(token, accessSecret);
  if (!payload.sub) throw new Error('Invalid token subject');
  return {
    sub: payload.sub,
    email: String(payload.email ?? ''),
    fullName: String(payload.fullName ?? ''),
  };
}

export async function signRefreshToken(userId: string, tokenId: string): Promise<string> {
  return new SignJWT({ jti: tokenId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${env.jwtRefreshTtlSeconds}s`)
    .sign(refreshSecret);
}

export async function verifyRefreshToken(token: string): Promise<{ userId: string; jti: string }> {
  const { payload } = await jwtVerify(token, refreshSecret);
  if (!payload.sub || !payload.jti) throw new Error('Invalid refresh token');
  return { userId: payload.sub, jti: String(payload.jti) };
}

export function signWebhookPayload(secret: string, timestampSec: number, rawBody: string): string {
  const signedPayload = `${timestampSec}.${rawBody}`;
  const sig = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

export function verifyWebhookSignature(
  secret: string,
  headerValue: string,
  rawBody: string,
  toleranceSec = 300
): boolean {
  const parts = Object.fromEntries(
    headerValue.split(',').map((kv) => {
      const [k, v] = kv.split('=');
      return [k?.trim() ?? '', v?.trim() ?? ''];
    })
  );
  const ts = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isFinite(ts) || !sig) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > toleranceSec) return false;

  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * SSRF Guard for user-configured webhook URLs:
 * Rejects non-HTTP(S) schemes, localhost, and private/link-local IP literals.
 */
export function validateSafeWebhookUrl(rawUrl: string): void {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Webhook URL must use HTTP or HTTPS');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::1'
  ) {
    throw new Error('Private or loopback webhook hosts are prohibited (SSRF policy)');
  }
  if (net.isIPv4(host)) {
    const octets = host.split('.').map(Number);
    const [a, b] = octets;
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b !== undefined && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      throw new Error('Private or metadata IP ranges are prohibited (SSRF policy)');
    }
  }
}

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  merchantId: string;
  role: RoleName;
  authType: 'jwt' | 'api_key';
}
