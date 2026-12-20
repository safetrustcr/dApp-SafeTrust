/**
 * Stellar amounts have 7 decimals. Sums are compared in stroops
 * (1 unit = 10,000,000 stroops), never as floats: 0.1 + 0.2 !== 0.3.
 * Same rules as apps/api/src/lib/stroops.ts.
 */
export const STROOPS_PER_UNIT = BigInt(10_000_000);

const DECIMAL = /^(\d+)(?:\.(\d{0,7}))?$/;

/** A non-negative amount with at most 7 decimals in stroops; null if it isn't one. Empty text is 0. */
export function toStroops(value: string | number | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    text = value.toFixed(7);
    if (Math.abs(Number(text) - value) > 1e-9 * Math.max(1, value)) return null;
  } else {
    text = value.trim();
    if (text === '') return BigInt(0);
  }
  const match = DECIMAL.exec(text);
  if (!match) return null;
  return BigInt(match[1]) * STROOPS_PER_UNIT + BigInt((match[2] ?? '').padEnd(7, '0'));
}

/** Stroops as a short decimal string: 12500000n → "1.25". */
export function fromStroops(stroops: bigint): string {
  const negative = stroops < BigInt(0);
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_UNIT;
  const fraction = (abs % STROOPS_PER_UNIT).toString().padStart(7, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}
