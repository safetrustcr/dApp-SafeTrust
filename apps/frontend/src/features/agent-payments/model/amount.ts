/**
 * Exact arithmetic for USDC decimal strings.
 *
 * The wire format keeps amounts as decimal strings so nothing is rounded on
 * the way in; adding them up has to stay exact too, so sums are taken in
 * integer units of 1e-7 (Stellar's stroop scale) with `BigInt` instead of in
 * binary floats. Formatting for display still goes through `formatUsdc`.
 */

/** Stellar amounts carry 7 decimal places. */
export const USDC_DECIMALS = 7;

const USDC_UNITS = 10n ** BigInt(USDC_DECIMALS);
const DECIMAL_AMOUNT = /^([+-]?)(\d*)(?:\.(\d*))?$/;

/** Converts a decimal string into integer units, or throws on bad input. */
export function usdcToUnits(amount: string): bigint {
  const match = DECIMAL_AMOUNT.exec(amount.trim());
  const wholeDigits = match?.[2] ?? "";
  const fractionDigits = match?.[3] ?? "";

  if (!match || (wholeDigits === "" && fractionDigits === "")) {
    throw new RangeError(`Invalid USDC amount: ${amount}`);
  }
  if (fractionDigits.length > USDC_DECIMALS) {
    throw new RangeError(`USDC amounts carry ${USDC_DECIMALS} decimals: ${amount}`);
  }

  const units =
    BigInt(wholeDigits || "0") * USDC_UNITS +
    BigInt(fractionDigits.padEnd(USDC_DECIMALS, "0"));

  return match[1] === "-" ? -units : units;
}

/** Renders integer units back as a decimal string, trimmed to 2+ decimals. */
export function unitsToUsdc(units: bigint): string {
  const sign = units < 0n ? "-" : "";
  const absolute = units < 0n ? -units : units;
  const whole = absolute / USDC_UNITS;
  const fraction = (absolute % USDC_UNITS)
    .toString()
    .padStart(USDC_DECIMALS, "0")
    .replace(/0+$/, "")
    .padEnd(2, "0");

  return `${sign}${whole}.${fraction}`;
}

/** Total of `amounts`, skipping the ones `shouldSkip` rejects. */
export function totalUsdc(
  amounts: readonly string[],
  shouldSkip: (amount: string, index: number) => boolean = () => false,
): string {
  const units = amounts.reduce(
    (sum, amount, index) =>
      shouldSkip(amount, index) ? sum : sum + usdcToUnits(amount),
    0n,
  );
  return unitsToUsdc(units);
}

/**
 * Share of `limit` that `spent` represents, clamped to 0-100 for a progress
 * bar. Uses integer units, so a penny over the limit reads as 100 and not as
 * floating point drift.
 */
export function usagePercentage(spent: string, limit: string): number {
  const limitUnits = usdcToUnits(limit);
  if (limitUnits <= 0n) return 0;
  const spentUnits = usdcToUnits(spent);
  if (spentUnits <= 0n) return 0;
  if (spentUnits >= limitUnits) return 100;
  return Number((spentUnits * 100n) / limitUnits);
}
