import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  ArrowLeftRight,
  ShoppingBag,
  Link2,
  FileCode2,
  RotateCcw,
  Users,
  Wallet,
  BookOpen,
  Landmark,
  Send,
  Scale,
  ShieldAlert,
  ListChecks,
  SlidersHorizontal,
  BarChart3,
  History,
  KeyRound,
  Webhook,
  Terminal,
  Radio,
  FlaskConical,
  Building2,
  UserCog,
  Shield,
  Plug,
  Settings,
  Search,
  Bell,
  HelpCircle,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  LogOut,
  Check,
} from 'lucide-react';
import { hasPermission, ROLE_LABELS, type Permission } from '@ledgerpay/shared-types';
import { cn, Breadcrumbs, type BreadcrumbItem } from '@ledgerpay/ui';
import { useAuth } from '../lib/auth.js';
import { apiRequest } from '../lib/api.js';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: Permission;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'OVERVIEW',
    items: [{ label: 'Home', to: '/app', icon: Home, permission: 'dashboard:read' }],
  },
  {
    id: 'payments',
    label: 'PAYMENTS',
    items: [
      { label: 'Transactions', to: '/app/transactions', icon: ArrowLeftRight, permission: 'payments:read' },
      { label: 'Orders', to: '/app/orders', icon: ShoppingBag, permission: 'orders:read' },
      { label: 'Payment Links', to: '/app/payment-links', icon: Link2, permission: 'payment_links:read' },
      { label: 'Payment Pages', to: '/app/payment-pages', icon: FileCode2, permission: 'payment_links:read' },
      { label: 'Refunds', to: '/app/refunds', icon: RotateCcw, permission: 'refunds:read' },
      { label: 'Customers', to: '/app/customers', icon: Users, permission: 'customers:read' },
    ],
  },
  {
    id: 'finops',
    label: 'FINANCIAL OPERATIONS',
    items: [
      { label: 'Wallets', to: '/app/wallets', icon: Wallet, permission: 'wallets:read' },
      { label: 'Ledger', to: '/app/ledger', icon: BookOpen, permission: 'ledger:read' },
      { label: 'Settlements', to: '/app/settlements', icon: Landmark, permission: 'settlements:read' },
      { label: 'Payouts', to: '/app/payouts', icon: Send, permission: 'payouts:read' },
      { label: 'Reconciliation', to: '/app/reconciliation', icon: Scale, permission: 'reconciliation:read' },
    ],
  },
  {
    id: 'risk',
    label: 'RISK MANAGEMENT',
    items: [
      { label: 'Risk Overview', to: '/app/risk', icon: ShieldAlert, permission: 'risk:read' },
      { label: 'Review Queue', to: '/app/risk/queue', icon: ListChecks, permission: 'risk:read' },
      { label: 'Risk Rules', to: '/app/risk/rules', icon: SlidersHorizontal, permission: 'risk:read' },
    ],
  },
  {
    id: 'analytics',
    label: 'ANALYTICS',
    items: [
      { label: 'Reports', to: '/app/reports', icon: BarChart3, permission: 'reports:read' },
      { label: 'Audit Logs', to: '/app/audit-logs', icon: History, permission: 'audit:read' },
    ],
  },
  {
    id: 'developers',
    label: 'DEVELOPERS',
    items: [
      { label: 'API Keys', to: '/app/developers/keys', icon: KeyRound, permission: 'developers:read' },
      { label: 'Webhooks', to: '/app/developers/webhooks', icon: Webhook, permission: 'developers:read' },
      { label: 'API Logs', to: '/app/developers/logs', icon: Terminal, permission: 'developers:read' },
      { label: 'Events', to: '/app/developers/events', icon: Radio, permission: 'developers:read' },
      { label: 'Sandbox Lab', to: '/app/developers/sandbox', icon: FlaskConical, permission: 'sandbox:simulate' },
      { label: 'API Docs', to: '/app/developers/docs', icon: BookOpen, permission: 'developers:read' },
    ],
  },
  {
    id: 'settings',
    label: 'SETTINGS',
    items: [
      { label: 'Business Profile', to: '/app/settings/profile', icon: Building2, permission: 'settings:read' },
      { label: 'Team Management', to: '/app/settings/team', icon: UserCog, permission: 'settings:read' },
      { label: 'Roles & Permissions', to: '/app/settings/roles', icon: Shield, permission: 'settings:read' },
      { label: 'Payment Providers', to: '/app/settings/providers', icon: Plug, permission: 'settings:read' },
      { label: 'Preferences', to: '/app/settings/preferences', icon: Settings, permission: 'settings:read' },
    ],
  },
];

interface SearchHit {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  route: string;
}

export function LedgerPayLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect width="28" height="28" rx="8" fill="#2563EB" />
        <path d="M7.5 8.5H12V16H20V19.5H7.5V8.5Z" fill="#FFFFFF" />
        <rect x="15" y="8.5" width="5.5" height="5" rx="2" fill="#93C5FD" />
      </svg>
      {!compact && <span className="text-[16px] font-semibold tracking-[-0.02em] text-white">LedgerPay</span>}
    </div>
  );
}

export function AppShell() {
  const { user, activeMerchant, activeRole, switchMerchant, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true,
    payments: true,
    finops: true,
    risk: true,
    analytics: true,
    developers: true,
    settings: false,
  });
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((i) => hasPermission(activeRole, i.permission)),
      })).filter((g) => g.items.length > 0),
    [activeRole]
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setWorkspaceMenuOpen(false);
        setProfileMenuOpen(false);
        setNotifOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!searchOpen) return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiRequest<{ results: SearchHit[] }>(`/search?q=${encodeURIComponent(q)}`);
        setSearchHits(res.results);
        setActiveSearchIdx(0);
      } catch {
        setSearchHits([]);
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    const parts = location.pathname.replace(/^\/app\/?/, '').split('/').filter(Boolean);
    if (parts.length === 0) return [{ label: 'Overview' }, { label: 'Home' }];
    return [
      { label: 'Workspace', onClick: () => navigate('/app') },
      ...parts.map((p) => ({ label: p.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) })),
    ];
  }, [location.pathname, navigate]);

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#0B1739] text-[#E2E8F0]">
      <div className="flex h-[60px] items-center justify-between border-b border-[#1E2E58] px-4">
        <NavLink to="/app" className="focus:outline-none">
          <LedgerPayLogo compact={collapsed} />
        </NavLink>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden rounded-[6px] p-1 text-[#94A3B8] hover:bg-[#14264D] hover:text-white lg:inline-flex"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Workspace Selector */}
      {!collapsed && activeMerchant && (
        <div className="relative border-b border-[#1E2E58] px-3 py-2.5">
          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen((o) => !o)}
            className="flex w-full items-center justify-between rounded-[6px] bg-[#14264D] px-2.5 py-2 text-left transition-colors hover:bg-[#1C3366]"
          >
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-white">{activeMerchant.name}</p>
              <p className="truncate text-[11px] text-[#94A3B8]">
                {ROLE_LABELS[activeRole]} · {activeMerchant.defaultCurrency}
              </p>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-[#94A3B8]" />
          </button>
          {workspaceMenuOpen && user && (
            <div className="absolute left-3 right-3 z-30 mt-1 rounded-[8px] border border-[#1E2E58] bg-[#14264D] p-1 shadow-xl">
              {user.merchants.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    switchMerchant(m.id);
                    setWorkspaceMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-[12px] text-[#E2E8F0] hover:bg-[#1E3A8A]/40"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.name}</p>
                    <p className="truncate text-[11px] text-[#94A3B8]">{ROLE_LABELS[m.role]}</p>
                  </div>
                  {m.id === activeMerchant.id && <Check className="h-3.5 w-3.5 text-[#60A5FA]" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Navigation Groups */}
      <nav aria-label="Primary sidebar" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3">
        {visibleGroups.map((group) => {
          const isOpen = openGroups[group.id] ?? true;
          return (
            <div key={group.id}>
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !isOpen }))}
                  className="mb-1 flex w-full items-center justify-between px-2 py-1 text-[10px] font-semibold tracking-wider text-[#94A3B8] hover:text-[#CBD5E1]"
                >
                  <span>{group.label}</span>
                  {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                </button>
              )}
              {(isOpen || collapsed) && (
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          end={item.to === '/app' || item.to === '/app/risk'}
                          title={collapsed ? item.label : undefined}
                          className={({ isActive }) =>
                            cn(
                              'flex items-center gap-2.5 rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150',
                              isActive
                                ? 'bg-[#2563EB] text-white'
                                : 'text-[#CBD5E1] hover:bg-[#14264D] hover:text-white'
                            )
                          }
                        >
                          <Icon className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Environment & User Footer */}
      <div className="border-t border-[#1E2E58] p-3 space-y-2">
        {!collapsed && (
          <div className="flex items-center justify-between rounded-[6px] bg-[#14264D] px-2.5 py-1.5 text-[11px]">
            <span className="flex items-center gap-1.5 text-[#CBD5E1]">
              <span className="h-2 w-2 rounded-full bg-[#D97706]" />
              Sandbox Mode
            </span>
            <NavLink to="/app/developers/docs" className="text-[#93C5FD] hover:underline">
              Docs
            </NavLink>
          </div>
        )}
        {user && (
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-[12px] font-semibold text-white">
                {user.fullName.charAt(0).toUpperCase()}
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-white">{user.fullName}</p>
                  <p className="truncate text-[11px] text-[#94A3B8]">{user.email}</p>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                type="button"
                onClick={() => void signOut()}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-[6px] p-1 text-[#94A3B8] hover:bg-[#14264D] hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F7FA] text-[#172B4D]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 transition-all duration-150 lg:block',
          collapsed ? 'w-[68px]' : 'w-[244px]'
        )}
      >
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[248px] shrink-0 shadow-2xl">{SidebarContent}</div>
          <div className="flex-1 bg-[#0B1739]/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#FFFFFF] px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              className="rounded-[6px] p-1.5 text-[#64748B] hover:bg-[#F1F5F9] lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Breadcrumbs items={breadcrumbs} className="max-w-[140px] truncate sm:max-w-none" />
          </div>

          <div className="flex items-center gap-2.5">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-9 items-center gap-2 rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 text-[13px] text-[#64748B] hover:border-[#94A3B8] hover:text-[#172B4D]"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Search payments, ledger, cases...</span>
              <kbd className="hidden rounded border border-[#CBD5E1] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] text-[#64748B] md:inline">
                ⌘K
              </kbd>
            </button>

            {/* Test Mode Indicator */}
            <span className="hidden items-center gap-1.5 rounded-[6px] border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-1 text-[12px] font-medium text-[#D97706] sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
              Test Mode
            </span>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-[6px] p-2 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172B4D]"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 z-30 mt-2 w-80 rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-3 shadow-xl">
                  <p className="text-[13px] font-semibold text-[#172B4D]">Operational Alerts</p>
                  <ul className="mt-2 divide-y divide-[#F1F5F9] text-[12px]">
                    <li className="py-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('/app/reconciliation');
                        }}
                        className="text-left hover:text-[#2563EB]"
                      >
                        Unresolved reconciliation exceptions require review.
                      </button>
                    </li>
                    <li className="py-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('/app/risk/queue');
                        }}
                        className="text-left hover:text-[#2563EB]"
                      >
                        Elevated-risk payments queued for analyst inspection.
                      </button>
                    </li>
                  </ul>
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label="Documentation"
              onClick={() => navigate('/app/developers/docs')}
              className="rounded-[6px] p-2 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172B4D]"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-[6px] border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1 text-[12px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#EFF6FF] text-[11px] font-semibold text-[#2563EB]">
                  {user?.fullName.charAt(0).toUpperCase() ?? 'L'}
                </span>
                <span className="hidden md:inline">{user?.fullName ?? 'Account'}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
              </button>
              {profileMenuOpen && (
                <div className="absolute right-0 z-30 mt-2 w-56 rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-1.5 shadow-xl">
                  <div className="border-b border-[#F1F5F9] px-2.5 py-2">
                    <p className="text-[12px] font-semibold text-[#172B4D]">{user?.fullName}</p>
                    <p className="text-[11px] text-[#64748B]">{ROLE_LABELS[activeRole]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigate('/app/settings/profile');
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12px] text-[#172B4D] hover:bg-[#F8FAFC]"
                  >
                    Business Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigate('/workspaces');
                    }}
                    className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12px] text-[#172B4D] hover:bg-[#F8FAFC]"
                  >
                    Switch Workspace
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[12px] text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Content */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>

      {/* Cmd+K Global Search Modal */}
      {searchOpen && (
        <div
          onClick={() => setSearchOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#0B1739]/50 p-4 pt-20"
          role="dialog"
          aria-modal="true"
          aria-label="Global financial search"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[#64748B]" />
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' && searchHits.length > 0) {
                    e.preventDefault();
                    setActiveSearchIdx((idx) => (idx + 1) % searchHits.length);
                  } else if (e.key === 'ArrowUp' && searchHits.length > 0) {
                    e.preventDefault();
                    setActiveSearchIdx((idx) => (idx - 1 + searchHits.length) % searchHits.length);
                  } else if (e.key === 'Enter' && searchHits[activeSearchIdx]) {
                    e.preventDefault();
                    const hit = searchHits[activeSearchIdx]!;
                    setSearchOpen(false);
                    setSearchQuery('');
                    navigate(hit.route);
                  }
                }}
                placeholder="Search payments, orders, refunds, customers, ledger, cases..."
                className="min-w-0 flex-1 text-[13px] text-[#172B4D] placeholder:text-[#94A3B8] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[11px] text-[#64748B] hover:text-[#172B4D]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="shrink-0 rounded-[6px] border border-[#E2E8F0] px-1.5 py-0.5 font-mono text-[11px] text-[#64748B] hover:bg-[#F8FAFC]"
              >
                ESC
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-2">
              {searchQuery.trim().length < 2 ? (
                <div className="px-2 py-3 space-y-2">
                  <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Quick Jump or Type 2+ Characters
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {[
                      { label: 'Transactions', route: '/app/transactions' },
                      { label: 'Ledger', route: '/app/ledger' },
                      { label: 'Reconciliation', route: '/app/reconciliation' },
                      { label: 'Risk Queue', route: '/app/risk/queue' },
                    ].map((q) => (
                      <button
                        key={q.route}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(q.route);
                        }}
                        className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left text-[12px] font-medium text-[#172B4D] hover:border-[#2563EB] hover:bg-[#EFF6FF]"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : searching ? (
                <p className="px-3 py-6 text-center text-[12px] text-[#64748B]">Searching across all financial records...</p>
              ) : searchHits.length === 0 ? (
                <p className="px-3 py-6 text-center text-[12px] text-[#64748B]">
                  No matching financial records found for "{searchQuery}".
                </p>
              ) : (
                <ul className="divide-y divide-[#F1F5F9]">
                  {searchHits.map((hit, idx) => (
                    <li key={`${hit.type}-${hit.id}`}>
                      <button
                        type="button"
                        onMouseEnter={() => setActiveSearchIdx(idx)}
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          navigate(hit.route);
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-[8px] px-3 py-2.5 text-left transition-colors',
                          idx === activeSearchIdx ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-[#172B4D]">{hit.title}</p>
                          <p className="truncate font-mono text-[11px] text-[#64748B]">{hit.subtitle}</p>
                        </div>
                        <span className="ml-3 shrink-0 rounded-[6px] border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">
                          {hit.type}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
