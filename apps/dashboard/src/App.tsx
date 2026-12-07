import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './lib/auth.js';
import { ToastProvider } from './components/ToastProvider.js';
import { AppShell } from './components/AppShell.js';
import { LandingPage } from './features/public/LandingPage.js';
import {
  SignInPage,
  SignUpPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  VerifyEmailPage,
  WorkspacesPage,
} from './features/public/AuthPages.js';
import { OnboardingPage } from './features/public/OnboardingPage.js';
import { HostedPaymentPage } from './features/public/HostedPaymentPage.js';
import { HomeDashboardPage } from './features/dashboard/HomeDashboardPage.js';
import { TransactionsPage } from './features/payments/TransactionsPage.js';
import { PaymentDetailPage } from './features/payments/PaymentDetailPage.js';
import { OrdersPage, PaymentLinksPage, CustomersPage } from './features/commerce/CommercePages.js';
import { RefundsPage } from './features/refunds/RefundsPage.js';
import { WalletsPage } from './features/wallets/WalletsPage.js';
import { LedgerPage } from './features/ledger/LedgerPage.js';
import { SettlementsPage } from './features/settlements/SettlementsPage.js';
import { PayoutsPage } from './features/settlements/PayoutsPage.js';
import { ReconciliationPage } from './features/reconciliation/ReconciliationPage.js';
import { RiskOverviewPage, RiskQueuePage, RiskRulesPage } from './features/risk/RiskPages.js';
import { ReportsPage, AuditLogsPage } from './features/reports/ReportsPages.js';
import {
  ApiKeysPage,
  WebhooksPage,
  ApiLogsPage,
  EventsExplorerPage,
  ApiDocsPage,
} from './features/developers/DeveloperPages.js';
import { SandboxLabPage } from './features/developers/SandboxLabPage.js';
import {
  BusinessProfilePage,
  TeamManagementPage,
  RolesPermissionsPage,
  PaymentProvidersPage,
  PreferencesPage,
} from './features/settings/SettingsPages.js';
import { LoadingSkeleton } from '@ledgerpay/ui';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/signin" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Website & Auth */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/signin" element={<SignInPage />} />
              <Route path="/signup" element={<SignUpPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/pay/:slug" element={<HostedPaymentPage />} />

              <Route
                path="/workspaces"
                element={
                  <ProtectedRoute>
                    <WorkspacesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute>
                    <OnboardingPage />
                  </ProtectedRoute>
                }
              />

              {/* Authenticated Operational Shell */}
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<HomeDashboardPage />} />
                <Route path="transactions" element={<TransactionsPage />} />
                <Route path="transactions/:id" element={<PaymentDetailPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="payment-links" element={<PaymentLinksPage />} />
                <Route path="payment-pages" element={<PaymentLinksPage pagesMode />} />
                <Route path="refunds" element={<RefundsPage />} />
                <Route path="customers" element={<CustomersPage />} />

                <Route path="wallets" element={<WalletsPage />} />
                <Route path="ledger" element={<LedgerPage />} />
                <Route path="settlements" element={<SettlementsPage />} />
                <Route path="payouts" element={<PayoutsPage />} />
                <Route path="reconciliation" element={<ReconciliationPage />} />

                <Route path="risk" element={<RiskOverviewPage />} />
                <Route path="risk/queue" element={<RiskQueuePage />} />
                <Route path="risk/rules" element={<RiskRulesPage />} />

                <Route path="reports" element={<ReportsPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />

                <Route path="developers/keys" element={<ApiKeysPage />} />
                <Route path="developers/webhooks" element={<WebhooksPage />} />
                <Route path="developers/logs" element={<ApiLogsPage />} />
                <Route path="developers/events" element={<EventsExplorerPage />} />
                <Route path="developers/sandbox" element={<SandboxLabPage />} />
                <Route path="developers/docs" element={<ApiDocsPage />} />

                <Route path="settings/profile" element={<BusinessProfilePage />} />
                <Route path="settings/team" element={<TeamManagementPage />} />
                <Route path="settings/roles" element={<RolesPermissionsPage />} />
                <Route path="settings/providers" element={<PaymentProvidersPage />} />
                <Route path="settings/preferences" element={<PreferencesPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
