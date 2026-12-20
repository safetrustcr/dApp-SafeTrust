/**
 * Stellar amounts have 7 decimals. Comparing them as floats lets 0.1 + 0.2
 * miss 0.3, so sums are checked in stroops (1 unit = 10,000,000 stroops).
 */
export const STROOPS_PER_UNIT = 10_000_000n;

const DECIMAL = /^(\d+)(?:\.(\d{1,7}))?$/;

/** Converts a non-negative amount with at most 7 decimals to stroops; null otherwise. */
export function toStroops(value: unknown): bigint | null {
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    text = value.toFixed(7);
    // More than 7 decimals: toFixed rounded it, so it no longer equals the input.
    if (Math.abs(Number(text) - value) > 1e-9 * Math.max(1, value)) return null;
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    return null;
  }
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const fraction = (match[2] ?? '').padEnd(7, '0');
  return BigInt(match[1]) * STROOPS_PER_UNIT + BigInt(fraction);
}

/** Stroops back to a decimal string without trailing zeros, e.g. 12500000n → "1.25". */
export function fromStroops(stroops: bigint): string {
  const whole = stroops / STROOPS_PER_UNIT;
  const fraction = (stroops % STROOPS_PER_UNIT).toString().padStart(7, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
