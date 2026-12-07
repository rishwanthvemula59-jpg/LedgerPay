import React from 'react';
import { Lock } from 'lucide-react';
import { hasPermission, type Permission, type RoleName } from '@ledgerpay/shared-types';

export interface PermissionGuardProps {
  role: RoleName;
  permission: Permission;
  children: React.ReactNode;
  fallback?: React.ReactNode;
  showDeniedNotice?: boolean;
}

export function PermissionGuard({
  role,
  permission,
  children,
  fallback = null,
  showDeniedNotice = false,
}: PermissionGuardProps) {
  if (hasPermission(role, permission)) {
    return <>{children}</>;
  }
  if (showDeniedNotice) {
    return (
      <div className="flex items-center gap-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-[13px] text-[#64748B]">
        <Lock className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
        <span>
          Your role (<strong className="font-medium text-[#172B4D]">{role}</strong>) does not have permission (
          <code className="font-mono text-[12px]">{permission}</code>) for this action.
        </span>
      </div>
    );
  }
  return <>{fallback}</>;
}
