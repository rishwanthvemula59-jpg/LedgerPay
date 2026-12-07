import { ShieldCheck, ShieldAlert, ShieldX } from 'lucide-react';
import type { RiskLevel } from '@ledgerpay/shared-types';
import { cn } from './cn.js';

export interface RiskIndicatorProps {
  score: number;
  level: RiskLevel;
  showScore?: boolean;
  className?: string;
}

export function RiskIndicator({ score, level, showScore = true, className }: RiskIndicatorProps) {
  const config: Record<RiskLevel, { label: string; classes: string; Icon: typeof ShieldCheck }> = {
    normal: {
      label: 'Normal',
      classes: 'bg-[#ECFDF3] text-[#16865C] border-[#BBF7D0]',
      Icon: ShieldCheck,
    },
    elevated: {
      label: 'Elevated',
      classes: 'bg-[#FFF7ED] text-[#D97706] border-[#FED7AA]',
      Icon: ShieldAlert,
    },
    highest: {
      label: 'Highest',
      classes: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
      Icon: ShieldX,
    },
  };

  const { label, classes, Icon } = config[level] ?? config.normal;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap',
        classes,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
      {showScore && <span className="font-mono text-[11px] opacity-85">({score})</span>}
    </span>
  );
}
