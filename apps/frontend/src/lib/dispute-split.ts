import { fromStroops, toStroops } from './stroops';

export type DisputeRole = 'approver' | 'serviceProvider';

export type SplitCheck = {
  /** What the two inputs add up to, as a decimal string ("—" when an input is invalid). */
  total: string;
  /** Balance minus total: positive means still to allocate, negative means over. */
  remaining: string | null;
  /** True only when both inputs are valid and add up exactly to the balance. */
  valid: boolean;
  problem: string | null;
  /** What to send to POST /api/escrow/resolve-dispute (zero shares left out). */
  distributions: Array<{ role: DisputeRole; amount: number }>;
};

/**
 * Checks a guest/host split of a disputed escrow. It must equal the balance the
 * contract holds exactly, compared in stroops so 7-decimal amounts never drift.
 */
export function checkDisputeSplit(
  guestInput: string,
  hostInput: string,
  balance: number | string | null | undefined,
): SplitCheck {
  const guest = toStroops(guestInput);
  const host = toStroops(hostInput);
  const target = balance === null || balance === undefined ? null : toStroops(balance);
  const zero = BigInt(0);

  if (guest === null || host === null) {
    return { total: '—', remaining: null, valid: false, problem: 'Enter amounts in USDC with at most 7 decimals.', distributions: [] };
  }
  const sum = guest + host;
  if (target === null) {
    return { total: fromStroops(sum), remaining: null, valid: false, problem: 'The escrow balance is not available yet.', distributions: [] };
  }

  const diff = target - sum;
  let problem: string | null = null;
  if (target === zero) problem = 'The escrow holds no funds to split.';
  else if (diff > zero) problem = `Allocate ${fromStroops(diff)} USDC more.`;
  else if (diff < zero) problem = `The split is ${fromStroops(-diff)} USDC over the balance.`;

  const distributions: SplitCheck['distributions'] = [];
  if (guest > zero) distributions.push({ role: 'approver', amount: Number(fromStroops(guest)) });
  if (host > zero) distributions.push({ role: 'serviceProvider', amount: Number(fromStroops(host)) });

  return { total: fromStroops(sum), remaining: fromStroops(diff), valid: problem === null, problem, distributions };
}

export const DISPUTE_REASONS = [
  'Property not as described',
  'Could not access the property',
  'Damage or deposit deduction',
  'Stay cancelled',
  'Other',
] as const;

export const MAX_DISPUTE_DESCRIPTION = 500;

/** The reason text stored with the dispute: the chosen reason (or the "Other" text) and the description. */
export function composeDisputeReason(reason: string, otherReason: string, description: string): string | null {
  const title = (reason === 'Other' ? otherReason : reason).trim();
  if (!title) return null;
  const details = description.trim();
  return details ? `${title}: ${details}` : title;
}
