import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, Building2, CheckCircle2 } from 'lucide-react';
import { ROLE_LABELS } from '@ledgerpay/shared-types';
import { useAuth } from '../../lib/auth.js';
import { apiRequest } from '../../lib/api.js';
import { LedgerPayLogo } from '../../components/AppShell.js';

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F7FA] px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <Link to="/" className="rounded-[6px] bg-[#0B1739] px-3 py-1.5">
          <LedgerPayLogo />
        </Link>
      </div>
      <div className="w-full max-w-md rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm">
        <h1 className="text-[20px] font-semibold text-[#172B4D]">{title}</h1>
        <p className="mt-1 text-[13px] text-[#64748B]">{subtitle}</p>
        <div className="mt-5">{children}</div>
      </div>
      <p className="mt-4 text-center text-[11px] text-[#64748B]">
        Sandbox Financial Infrastructure Environment · No real money or live bank credentials.
      </p>
    </div>
  );
}

export function SignInPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await signIn(email, password);
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Sign in to LedgerPay" subtitle="Access your merchant financial operations workspace.">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="signin-email" className="block text-[12px] font-medium text-[#172B4D]">
            Work email
          </label>
          <input
            id="signin-email"
            type="email"
            required
            placeholder="name@company.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px] focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="signin-password" className="block text-[12px] font-medium text-[#172B4D]">
              Password
            </label>
            <Link to="/forgot-password" className="text-[12px] text-[#2563EB] hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative mt-1">
            <input
              id="signin-password"
              type={showPass ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-9 w-full rounded-[6px] border border-[#CBD5E1] pl-3 pr-9 text-[13px] focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="button"
              aria-label={showPass ? 'Hide password' : 'Show password'}
              onClick={() => setShowPass((s) => !s)}
              className="absolute right-2.5 top-2 text-[#64748B] hover:text-[#172B4D]"
            >
              {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-[8px] bg-[#2563EB] text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50"
        >
          {loading ? 'Signing in...' : 'Sign in'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      <p className="mt-5 text-center text-[12px] text-[#64748B]">
        New to LedgerPay?{' '}
        <Link to="/signup" className="font-medium text-[#2563EB] hover:underline">
          Create sandbox account
        </Link>
      </p>
    </AuthLayout>
  );
}

export function SignUpPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await signUp({ fullName, email, password, businessName });
      navigate('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Create sandbox account" subtitle="Provision an isolated merchant workspace in seconds.">
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {error && (
          <div role="alert" className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]">
            {error}
          </div>
        )}
        <div>
          <label className="block text-[12px] font-medium text-[#172B4D]">Full name</label>
          <input
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ananya Sharma"
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px] focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[12px] font-medium text-[#172B4D]">Business name</label>
          <input
            type="text"
            required
            minLength={2}
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Deccan Commerce Pvt Ltd"
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px] focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[12px] font-medium text-[#172B4D]">Work email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ananya@deccancommerce.in"
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px] focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[12px] font-medium text-[#172B4D]">Password (min 8 chars)</label>
          <div className="relative mt-1">
            <input
              type={showPass ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-9 w-full rounded-[6px] border border-[#CBD5E1] pl-3 pr-9 text-[13px] focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="button"
              aria-label={showPass ? 'Hide password' : 'Show password'}
              onClick={() => setShowPass((s) => !s)}
              className="absolute right-2.5 top-2 text-[#64748B]"
            >
              {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="h-9 w-full rounded-[8px] bg-[#2563EB] text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50"
        >
          {loading ? 'Provisioning workspace...' : 'Create account'}
        </button>
      </form>
      <p className="mt-4 text-center text-[12px] text-[#64748B]">
        Already registered?{' '}
        <Link to="/signin" className="font-medium text-[#2563EB] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/auth/forgot-password', { method: 'POST', body: { email }, skipAuth: true });
    } catch {
      // Uniform response to prevent email enumeration
    }
    setSubmitted(true);
  }

  return (
    <AuthLayout title="Reset your password" subtitle="Enter your email to receive sandbox recovery instructions.">
      {submitted ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-[6px] border border-[#BBF7D0] bg-[#ECFDF3] p-3 text-[12px] text-[#16865C]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>If an account exists for {email}, a sandbox reset token has been generated.</span>
          </div>
          <Link to="/reset-password" className="block text-center text-[13px] font-medium text-[#2563EB] hover:underline">
            Proceed to Reset Password
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[#172B4D]">Work email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <button type="submit" className="h-9 w-full rounded-[6px] bg-[#2563EB] text-[13px] font-medium text-white">
            Send reset link
          </button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/auth/reset-password', { method: 'POST', body: { token, password }, skipAuth: true }).catch(() => null);
    setDone(true);
  }

  return (
    <AuthLayout title="Set new password" subtitle="Choose a strong password for your LedgerPay account.">
      {done ? (
        <div className="space-y-3 text-center">
          <p className="text-[13px] text-[#16865C]">Password reset flow completed.</p>
          <Link to="/signin" className="inline-block rounded-[6px] bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white">
            Return to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[12px] font-medium text-[#172B4D]">Reset token</label>
            <input
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#172B4D]">New password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <button type="submit" className="h-9 w-full rounded-[6px] bg-[#2563EB] text-[13px] font-medium text-white">
            Update password
          </button>
        </form>
      )}
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  return (
    <AuthLayout title="Verify your email" subtitle="Sandbox email verification status.">
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-[6px] border border-[#BBF7D0] bg-[#ECFDF3] p-3 text-[12px] text-[#16865C]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Sandbox accounts are pre-verified for immediate testing.</span>
        </div>
        <Link to="/app" className="block rounded-[6px] bg-[#2563EB] py-2 text-center text-[13px] font-medium text-white">
          Continue to Dashboard
        </Link>
      </div>
    </AuthLayout>
  );
}

export function WorkspacesPage() {
  const { user, activeMerchant, switchMerchant } = useAuth();
  const navigate = useNavigate();

  return (
    <AuthLayout title="Select merchant workspace" subtitle="Tenant isolation ensures strict financial separation across entities.">
      <div className="space-y-2">
        {user?.merchants.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              switchMerchant(m.id);
              navigate('/app');
            }}
            className="flex w-full items-center justify-between rounded-[8px] border border-[#E2E8F0] p-3 text-left hover:border-[#2563EB] hover:bg-[#EFF6FF]/40"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-[6px] bg-[#EFF6FF] text-[#2563EB]">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[13px] font-semibold text-[#172B4D]">{m.name}</p>
                <p className="text-[11px] text-[#64748B]">
                  {ROLE_LABELS[m.role]} · {m.defaultCurrency} · {m.environment}
                </p>
              </div>
            </div>
            {activeMerchant?.id === m.id && (
              <span className="rounded bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">Active</span>
            )}
          </button>
        ))}
      </div>
    </AuthLayout>
  );
}
