/**
 * Decimal-string money for the agent API (#652). Amounts cross the wire as
 * strings with exactly 7 decimals (USDC on Stellar); comparisons run on
 * BigInt stroops so no float ever decides a spending limit.
 */

const DECIMAL_RE = /^\d+(\.\d{1,7})?$/;

export function isDecimalString(value: unknown): value is string {
  return typeof value === 'string' && DECIMAL_RE.test(value.trim());
}

/** Parses a decimal string/number into stroops (1 unit = 10^7). Throws on junk. */
export function toStroops(value: string | number): bigint {
  const text = typeof value === 'number' ? value.toFixed(7) : value.trim();
  if (!DECIMAL_RE.test(text)) throw new Error(`Not a decimal amount: ${String(value)}`);
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, '0'));
}

export function formatAmount(value: string | number | bigint): string {
  const stroops = typeof value === 'bigint' ? value : toStroops(value);
  const whole = stroops / 10_000_000n;
  const fraction = (stroops % 10_000_000n).toString().padStart(7, '0');
  return `${whole.toString()}.${fraction}`;
}
