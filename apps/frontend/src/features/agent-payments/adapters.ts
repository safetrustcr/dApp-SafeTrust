export type AgentAmount = string;

export function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Missing required field: ${field}`);
  }
  return value;
}

export function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function formatAgentAmount(rawAmount: unknown): AgentAmount {
  return requireString(rawAmount, 'amount');
}

export function mapAgentActivity(value: unknown) {
  if (!value || typeof value !== 'object') throw new Error('Missing required field: activity');
  const row = value as Record<string, unknown>;
  return {
    id: requireString(row.id, 'id'),
    amount: formatAgentAmount(row.amount),
    status: optionalString(row.status),
  };
}
