const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

let inMemoryTokens: SessionTokens | null = null;
let activeMerchantId: string | null = null;

export function setSessionTokens(tokens: SessionTokens | null) {
  inMemoryTokens = tokens;
  if (tokens) {
    sessionStorage.setItem('lp_refresh_token', tokens.refreshToken);
  } else {
    sessionStorage.removeItem('lp_refresh_token');
  }
}

export function getAccessToken(): string | null {
  return inMemoryTokens?.accessToken ?? null;
}

export function getStoredRefreshToken(): string | null {
  return inMemoryTokens?.refreshToken ?? sessionStorage.getItem('lp_refresh_token');
}

export function setActiveMerchantId(merchantId: string | null) {
  activeMerchantId = merchantId;
  if (merchantId) {
    sessionStorage.setItem('lp_merchant_id', merchantId);
  } else {
    sessionStorage.removeItem('lp_merchant_id');
  }
}

export function getActiveMerchantId(): string | null {
  return activeMerchantId ?? sessionStorage.getItem('lp_merchant_id');
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly type: string;
  readonly requestId?: string;

  constructor(status: number, message: string, code = 'api_error', type = 'api_error', requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.type = type;
    this.requestId = requestId;
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return false;
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        setSessionTokens(null);
        return false;
      }
      const json = (await res.json()) as { accessToken: string; refreshToken: string };
      setSessionTokens({ accessToken: json.accessToken, refreshToken: json.refreshToken });
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    idempotencyKey?: string;
    skipAuth?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (!options.skipAuth && inMemoryTokens?.accessToken) {
    headers.Authorization = `Bearer ${inMemoryTokens.accessToken}`;
  }
  const merchantId = getActiveMerchantId();
  if (merchantId && !headers['X-Merchant-Id']) {
    headers['X-Merchant-Id'] = merchantId;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  let res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (res.status === 401 && !options.skipAuth) {
    const refreshed = await tryRefreshSession();
    if (refreshed && inMemoryTokens?.accessToken) {
      headers.Authorization = `Bearer ${inMemoryTokens.accessToken}`;
      res = await fetch(`${API_BASE}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: options.signal,
      });
    }
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ApiRequestError(
        res.status,
        'Backend API is unavailable on this deployment.',
        'api_unavailable',
        'api_error'
      );
    }
  }

  if (!res.ok) {
    const errObj = (parsed.error as Record<string, string> | undefined) ?? {};
    throw new ApiRequestError(
      res.status,
      errObj.message ?? `Request failed (${res.status})`,
      errObj.code ?? 'api_error',
      errObj.type ?? 'api_error',
      errObj.request_id
    );
  }

  return parsed as T;
}

export function newIdempotencyKey(prefix = 'idem'): string {
  return `${prefix}_${crypto.randomUUID()}`;
}
