export type RoleName =
  | 'platform_admin'
  | 'merchant_owner'
  | 'developer'
  | 'finance_officer'
  | 'risk_analyst'
  | 'auditor';

export type Permission =
  | 'dashboard:read'
  | 'payments:read'
  | 'payments:write'
  | 'payments:capture'
  | 'refunds:read'
  | 'refunds:write'
  | 'orders:read'
  | 'orders:write'
  | 'payment_links:read'
  | 'payment_links:write'
  | 'customers:read'
  | 'customers:write'
  | 'wallets:read'
  | 'wallets:transfer'
  | 'wallets:freeze'
  | 'ledger:read'
  | 'ledger:adjust'
  | 'ledger:reconstruct'
  | 'settlements:read'
  | 'payouts:read'
  | 'payouts:create'
  | 'payouts:approve'
  | 'reconciliation:read'
  | 'reconciliation:write'
  | 'reconciliation:resolve'
  | 'risk:read'
  | 'risk:review'
  | 'risk:rules_write'
  | 'reports:read'
  | 'audit:read'
  | 'developers:read'
  | 'developers:write'
  | 'sandbox:simulate'
  | 'settings:read'
  | 'settings:write'
  | 'team:manage';

export const ROLE_LABELS: Record<RoleName, string> = {
  platform_admin: 'Platform Administrator',
  merchant_owner: 'Merchant Owner',
  developer: 'Developer',
  finance_officer: 'Finance Officer',
  risk_analyst: 'Risk Analyst',
  auditor: 'Auditor',
};

const ALL_PERMISSIONS: Permission[] = [
  'dashboard:read',
  'payments:read',
  'payments:write',
  'payments:capture',
  'refunds:read',
  'refunds:write',
  'orders:read',
  'orders:write',
  'payment_links:read',
  'payment_links:write',
  'customers:read',
  'customers:write',
  'wallets:read',
  'wallets:transfer',
  'wallets:freeze',
  'ledger:read',
  'ledger:adjust',
  'ledger:reconstruct',
  'settlements:read',
  'payouts:read',
  'payouts:create',
  'payouts:approve',
  'reconciliation:read',
  'reconciliation:write',
  'reconciliation:resolve',
  'risk:read',
  'risk:review',
  'risk:rules_write',
  'reports:read',
  'audit:read',
  'developers:read',
  'developers:write',
  'sandbox:simulate',
  'settings:read',
  'settings:write',
  'team:manage',
];

export const ROLE_PERMISSIONS: Record<RoleName, Permission[]> = {
  platform_admin: ALL_PERMISSIONS,
  merchant_owner: ALL_PERMISSIONS,
  developer: [
    'dashboard:read',
    'payments:read',
    'payments:write',
    'orders:read',
    'orders:write',
    'payment_links:read',
    'payment_links:write',
    'customers:read',
    'developers:read',
    'developers:write',
    'sandbox:simulate',
    'settings:read',
  ],
  finance_officer: [
    'dashboard:read',
    'payments:read',
    'payments:capture',
    'refunds:read',
    'refunds:write',
    'orders:read',
    'customers:read',
    'wallets:read',
    'wallets:transfer',
    'wallets:freeze',
    'ledger:read',
    'ledger:adjust',
    'ledger:reconstruct',
    'settlements:read',
    'payouts:read',
    'payouts:create',
    'payouts:approve',
    'reconciliation:read',
    'reconciliation:write',
    'reconciliation:resolve',
    'reports:read',
    'audit:read',
  ],
  risk_analyst: [
    'dashboard:read',
    'payments:read',
    'customers:read',
    'risk:read',
    'risk:review',
    'risk:rules_write',
    'reports:read',
    'audit:read',
  ],
  auditor: [
    'dashboard:read',
    'payments:read',
    'refunds:read',
    'orders:read',
    'customers:read',
    'wallets:read',
    'ledger:read',
    'settlements:read',
    'payouts:read',
    'reconciliation:read',
    'risk:read',
    'reports:read',
    'audit:read',
    'settings:read',
  ],
};

export function hasPermission(role: RoleName, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
