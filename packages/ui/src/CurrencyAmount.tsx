import { formatMinorCurrency, type CurrencyCode } from '@ledgerpay/shared-types';
import { cn } from './cn.js';

export interface CurrencyAmountProps {
  minorAmount: string | number | bigint;
  currency?: CurrencyCode;
  compact?: boolean;
  className?: string;
  showSign?: boolean;
}

export function CurrencyAmount({
  minorAmount,
  currency = 'INR',
  compact = false,
  className,
  showSign = false,
}: CurrencyAmountProps) {
  const formatted = formatMinorCurrency(minorAmount, currency, { compact });
  const isNegative = formatted.startsWith('-');
  const display = showSign && !isNegative && formatted !== '₹0.00' ? `+${formatted}` : formatted;

  return (
    <span
      className={cn('font-medium tabular-nums tracking-[-0.01em] whitespace-nowrap', className)}
      title={compact ? formatMinorCurrency(minorAmount, currency) : undefined}
    >
      {display}
    </span>
  );
}
