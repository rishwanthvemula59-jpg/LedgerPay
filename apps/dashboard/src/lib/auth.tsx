import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { AuthUser, MerchantSummary, RoleName } from '@ledgerpay/shared-types';
import {
  apiRequest,
  getActiveMerchantId,
  getStoredRefreshToken,
  setActiveMerchantId,
  setSessionTokens,
} from './api.js';

interface AuthContextValue {
  user: AuthUser | null;
  activeMerchant: MerchantSummary | null;
  activeRole: RoleName;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: { fullName: string; email: string; password: string; businessName: string }) => Promise<void>;
  signOut: () => Promise<void>;
  switchMerchant: (merchantId: string) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

let inFlightInitialRefresh: Promise<{ accessToken: string; refreshToken: string; user: AuthUser } | null> | null = null;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeMerchant, setActiveMerchant] = useState<MerchantSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const applyMerchantSelection = useCallback((nextUser: AuthUser | null) => {
    if (!nextUser || nextUser.merchants.length === 0) {
      setActiveMerchant(null);
      setActiveMerchantId(null);
      return;
    }
    const storedId = getActiveMerchantId();
    const matched = nextUser.merchants.find((m) => m.id === storedId) ?? nextUser.merchants[0]!;
    setActiveMerchant(matched);
    setActiveMerchantId(matched.id);
  }, []);

  const refreshUser = useCallback(async () => {
    const refreshToken = getStoredRefreshToken();
    if (!refreshToken) {
      setUser(null);
      setActiveMerchant(null);
      setLoading(false);
      return;
    }
    try {
      if (!inFlightInitialRefresh) {
        inFlightInitialRefresh = apiRequest<{ accessToken: string; refreshToken: string; user: AuthUser }>(
          '/auth/refresh',
          { method: 'POST', body: { refreshToken }, skipAuth: true }
        ).finally(() => {
          setTimeout(() => {
            inFlightInitialRefresh = null;
          }, 500);
        });
      }
      const refreshed = await inFlightInitialRefresh;
      if (refreshed) {
        setSessionTokens({ accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken });
        setUser(refreshed.user);
        applyMerchantSelection(refreshed.user);
      }
    } catch {
      setSessionTokens(null);
      setUser(null);
      setActiveMerchant(null);
    } finally {
      setLoading(false);
    }
  }, [applyMerchantSelection]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const signIn = async (email: string, password: string) => {
    const res = await apiRequest<{ accessToken: string; refreshToken: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuth: true,
    });
    setSessionTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    setUser(res.user);
    applyMerchantSelection(res.user);
  };

  const signUp = async (input: { fullName: string; email: string; password: string; businessName: string }) => {
    const res = await apiRequest<{ accessToken: string; refreshToken: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: input,
      skipAuth: true,
    });
    setSessionTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    setUser(res.user);
    applyMerchantSelection(res.user);
  };

  const signOut = async () => {
    const refreshToken = getStoredRefreshToken();
    try {
      if (refreshToken) {
        await apiRequest('/auth/logout', { method: 'POST', body: { refreshToken } });
      }
    } catch {
      // Ignore logout network error
    }
    setSessionTokens(null);
    setActiveMerchantId(null);
    setUser(null);
    setActiveMerchant(null);
  };

  const switchMerchant = (merchantId: string) => {
    if (!user) return;
    const found = user.merchants.find((m) => m.id === merchantId);
    if (found) {
      setActiveMerchant(found);
      setActiveMerchantId(found.id);
    }
  };

  const activeRole: RoleName = activeMerchant?.role ?? 'auditor';

  return (
    <AuthContext.Provider
      value={{
        user,
        activeMerchant,
        activeRole,
        loading,
        signIn,
        signUp,
        signOut,
        switchMerchant,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
