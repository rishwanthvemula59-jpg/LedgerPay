export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'SGD';

export const SUPPORTED_CURRENCIES: Record<CurrencyCode, { symbol: string; decimals: number; locale: string }> = {
  INR: { symbol: '₹', decimals: 2, locale: 'en-IN' },
  USD: { symbol: '$', decimals: 2, locale: 'en-US' },
  EUR: { symbol: '€', decimals: 2, locale: 'de-DE' },
  GBP: { symbol: '£', decimals: 2, locale: 'en-GB' },
  SGD: { symbol: 'S$', decimals: 2, locale: 'en-SG' },
};

/**
 * Safely parse a string, number, or bigint into integer minor units (bigint).
 * Throws if a non-integer float is supplied.
 */
export function toMinorBigInt(value: string | number | bigint): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`Unsafe integer minor unit amount: ${value}`);
    }
    return BigInt(value);
  }
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new RangeError(`Invalid integer minor unit string: "${value}"`);
  }
  return BigInt(trimmed);
}

/**
 * Format integer minor units (paise/cents) into an Indian or international currency string
 * using integer arithmetic only for decimal separation.
 */
export function formatMinorCurrency(
  minorAmount: string | number | bigint,
  currency: CurrencyCode = 'INR',
  options?: { compact?: boolean; includeSymbol?: boolean }
): string {
  const meta = SUPPORTED_CURRENCIES[currency] ?? SUPPORTED_CURRENCIES.INR;
  const raw = toMinorBigInt(minorAmount);
  const negative = raw < 0n;
  const abs = negative ? -raw : raw;
  const factor = 100n;
  const whole = abs / factor;
  const fraction = abs % factor;

  if (options?.compact && currency === 'INR') {
    const numWhole = Number(whole) + Number(fraction) / 100;
    const prefix = `${negative ? '-' : ''}${options.includeSymbol === false ? '' : meta.symbol}`;
    if (numWhole >= 1e7) {
      return `${prefix}${(numWhole / 1e7).toFixed(2)} Cr`;
    }
    if (numWhole >= 1e5) {
      return `${prefix}${(numWhole / 1e5).toFixed(2)} L`;
    }
    if (numWhole >= 1e3) {
      return `${prefix}${(numWhole / 1e3).toFixed(1)}K`;
    }
  }

  const wholeStr = formatIndianOrStandardGrouping(whole.toString(), currency);
  const fracStr = fraction.toString().padStart(2, '0');
  const symbol = options?.includeSymbol === false ? '' : meta.symbol;
  return `${negative ? '-' : ''}${symbol}${wholeStr}.${fracStr}`;
}

function formatIndianOrStandardGrouping(digits: string, currency: CurrencyCode): string {
  if (digits.length <= 3) return digits;
  if (currency === 'INR') {
    const lastThree = digits.slice(-3);
    const rest = digits.slice(0, -3);
    const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return `${groupedRest},${lastThree}`;
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Convert major decimal string (e.g. "1250.50") to minor units bigint without floating-point inaccuracy.
 */
export function decimalStringToMinor(input: string): bigint {
  const trimmed = input.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new RangeError(`Invalid monetary decimal format: "${input}"`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = BigInt(match[2] ?? '0');
  const fracRaw = (match[3] ?? '').padEnd(2, '0');
  const frac = BigInt(fracRaw);
  return sign * (whole * 100n + frac);
}

/**
 * JSON.stringify replacer that converts bigint values to strings safely.
 */
export function serializeJsonWithBigInt(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
}
