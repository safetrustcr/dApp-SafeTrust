/**
 * What the dispute screens need beyond public.escrows: the statement the party
 * gave when opening the dispute, and the balance the contract holds now.
 */
import { hasuraRequest } from './hasura.js';
import { trustlessWorkRequest } from './trustlesswork.js';
import type { DisputeRecord, EvidenceItem } from './dispute-statement.js';

export type OpenedDispute = {
  reason: string | null;
  evidence: EvidenceItem[];
  openedBy: string;
  openedAt: string | null;
  recordHash: string | null;
};

/**
 * The statement stored with the latest dispute the parties actually submitted
 * (a built but unsigned dispute is not one). Null when none was submitted.
 */
export async function getOpenedDispute(engagementId: string): Promise<OpenedDispute | null> {
  const data = await hasuraRequest<{
    escrow_pending_actions: Array<{
      signer_address: string;
      payload: Record<string, unknown> | null;
      submitted_at: string | null;
    }>;
  }>(
    `query OpenedDispute($engagementId: String!) {
       escrow_pending_actions(
         where: {
           engagement_id: { _eq: $engagementId }
           action: { _eq: "dispute" }
           status: { _in: ["submitted", "confirmed"] }
         }
         order_by: { submitted_at: desc_nulls_last }
         limit: 1
       ) { signer_address payload submitted_at }
     }`,
    { engagementId },
  );
  const row = data.escrow_pending_actions[0];
  if (!row) return null;
  const record = row.payload?.disputeRecord as DisputeRecord | undefined;
  const recordHash = row.payload?.disputeRecordHash;
  return {
    reason: record?.statement?.reason ?? null,
    evidence: record?.statement?.evidence ?? [],
    openedBy: row.signer_address,
    openedAt: row.submitted_at,
    recordHash: typeof recordHash === 'string' ? recordHash : null,
  };
}

/**
 * The escrow balance read from the ledger through Trustless Work
 * (`validateOnChain=true`). Null when it can't be read; callers fall back to
 * the stored amount.
 */
export async function getOnChainBalance(contractId: string): Promise<number | null> {
  const params = new URLSearchParams();
  params.append('contractIds[]', contractId);
  params.append('validateOnChain', 'true');
  try {
    const body = await trustlessWorkRequest<unknown>(`/helper/get-escrow-by-contract-ids?${params}`, { method: 'GET' });
    const list = Array.isArray(body)
      ? body
      : Array.isArray((body as { escrows?: unknown[] })?.escrows)
        ? (body as { escrows: unknown[] }).escrows
        : [body];
    const escrow = (list as Array<Record<string, unknown> | null>).find(
      (e) => e?.contractId === contractId || e?.contract_id === contractId,
    ) ?? (list.length === 1 ? (list[0] as Record<string, unknown> | null) : null);
    const balance = Number(escrow?.balance);
    return escrow && escrow.balance !== undefined && escrow.balance !== null && Number.isFinite(balance) ? balance : null;
  } catch (error) {
    console.warn(`[dispute] on-chain balance unavailable for ${contractId}:`, error instanceof Error ? error.message : error);
    return null;
  }
}
