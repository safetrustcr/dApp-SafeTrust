/**
 * Server-side agent spending limits (#652, port of backend-SafeTrust#944).
 * The guest owns these values; an agent session may read them but never
 * change them. Defaults live here and only here.
 */
import { ApiError } from '../http/api-error.js';
import { formatAmount, isDecimalString, toStroops } from './agent-money.js';
import { hasuraRequest } from './hasura.js';

export const DEFAULT_AGENT_LIMITS = {
  max_per_call: '0.1000000',
  session_budget: '0.1500000',
  max_deposit: '200.0000000',
  currency: 'USDC',
} as const;

export type AgentLimits = {
  max_per_call: string;
  session_budget: string;
  max_deposit: string;
  currency: string;
  updated_at: string | null;
};

type LimitsRow = {
  max_per_call: string | number;
  session_budget: string | number;
  max_deposit: string | number;
  asset_code: string;
  updated_at: string;
};

const FIELDS = 'max_per_call session_budget max_deposit asset_code updated_at';

function toLimits(row: LimitsRow | undefined): AgentLimits {
  if (!row) return { ...DEFAULT_AGENT_LIMITS, updated_at: null };
  return {
    max_per_call: formatAmount(row.max_per_call),
    session_budget: formatAmount(row.session_budget),
    max_deposit: formatAmount(row.max_deposit),
    currency: row.asset_code,
    updated_at: row.updated_at,
  };
}

export async function getAgentLimits(userId: string): Promise<AgentLimits> {
  const data = await hasuraRequest<{ agent_spending_limits: LimitsRow[] }>(
    `query AgentLimits($userId: String!) {
       agent_spending_limits(where: { user_id: { _eq: $userId } }, limit: 1) { ${FIELDS} }
     }`,
    { userId },
  );
  return toLimits(data.agent_spending_limits[0]);
}

export type LimitsInput = { max_per_call: unknown; session_budget: unknown; max_deposit: unknown };

/**
 * Largest limit the API accepts. Hasura returns numeric columns as JSON
 * numbers (the deployment does not stringify numerics), and a JSON number
 * only preserves 7-decimal values exactly below ~1.3e8; capping limits at
 * 100M USDC keeps every stored limit round-tripping through that boundary
 * without losing its last decimal. The same bound is a CHECK constraint on
 * agent_spending_limits.
 */
export const MAX_AGENT_LIMIT = '100000000.0000000';

/** Validates a PUT body; every failure names the offending field (400). */
export function validateLimitsInput(body: LimitsInput): Omit<AgentLimits, 'currency' | 'updated_at'> {
  const parsed = {} as Record<keyof LimitsInput, string>;
  for (const field of ['max_per_call', 'session_budget', 'max_deposit'] as const) {
    const value = body[field];
    if (!isDecimalString(value) || toStroops(value) <= 0n) {
      throw new ApiError(400, 'INVALID_LIMIT', `${field} must be a decimal string greater than 0 with at most 7 decimals.`);
    }
    if (toStroops(value) > toStroops(MAX_AGENT_LIMIT)) {
      throw new ApiError(400, 'INVALID_LIMIT', `${field} must not exceed ${MAX_AGENT_LIMIT}.`);
    }
    parsed[field] = formatAmount(value);
  }
  if (toStroops(parsed.max_per_call) > toStroops(parsed.session_budget)) {
    throw new ApiError(400, 'INVALID_LIMIT', 'max_per_call must not exceed session_budget.');
  }
  return parsed;
}

export async function upsertAgentLimits(userId: string, tenantId: string, input: LimitsInput): Promise<AgentLimits> {
  const values = validateLimitsInput(input);
  const data = await hasuraRequest<{ insert_agent_spending_limits_one: LimitsRow }>(
    `mutation UpsertAgentLimits($object: agent_spending_limits_insert_input!) {
       insert_agent_spending_limits_one(
         object: $object
         on_conflict: {
           constraint: agent_spending_limits_pkey
           update_columns: [max_per_call, session_budget, max_deposit, asset_code, updated_at]
         }
       ) { ${FIELDS} }
     }`,
    {
      object: {
        user_id: userId,
        tenant_id: tenantId,
        ...values,
        asset_code: 'USDC',
        updated_at: new Date().toISOString(),
      },
    },
  );
  return toLimits(data.insert_agent_spending_limits_one);
}

/**
 * Refuses an agent-paid call priced above max_per_call. The x402 middleware
 * (#651, not yet merged) must call this before sending its 402 challenge;
 * user sessions are never limited and must not be passed here.
 */
export async function assertAgentPriceWithinLimit(userId: string, price: string): Promise<void> {
  const limits = await getAgentLimits(userId);
  if (toStroops(price) > toStroops(limits.max_per_call)) {
    throw new ApiError(403, 'LIMIT_EXCEEDED', 'limit_exceeded: price is above max_per_call.');
  }
}

/** Refuses a deposit approval above the guest's max_deposit. */
export async function assertDepositWithinLimit(userId: string, deposit: string): Promise<void> {
  const limits = await getAgentLimits(userId);
  if (toStroops(deposit) > toStroops(limits.max_deposit)) {
    throw new ApiError(403, 'LIMIT_EXCEEDED', 'limit_exceeded: deposit is above max_deposit.');
  }
}
