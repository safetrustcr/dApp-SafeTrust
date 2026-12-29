/**
 * Agent wallet links (#650): which guest an agent's Stellar wallet acts for.
 *
 * The guest creates a link and may revoke it at any time. An address has at
 * most one active link (partial unique index agent_wallet_links_active_address).
 */
import { ApiError } from '../http/api-error.js';
import { hasuraRequest, isUniqueViolation } from './hasura.js';

export type AgentWalletLink = {
  id: string;
  wallet_address: string;
  label: string | null;
  status: 'active' | 'revoked';
  created_at: string;
  revoked_at: string | null;
};

export type ActiveAgentLink = { id: string; user_id: string };

const FIELDS = 'id wallet_address label status created_at revoked_at';

/** Longest time a link revoked through another API instance keeps working here. */
export const LINK_CACHE_TTL_MS = 60_000;
const MAX_CACHED_LINKS = 10_000;

const cache = new Map<string, { link: ActiveAgentLink; expiresAt: number }>();
/** Bumped on revoke, so a lookup already in flight cannot re-cache a revoked link. */
let revision = 0;

export function clearAgentLinkCache(): void {
  revision += 1;
  cache.clear();
}

/** Reads the active link from the database, never the cache. */
export async function findActiveAgentWalletLink(address: string): Promise<ActiveAgentLink | null> {
  const data = await hasuraRequest<{ agent_wallet_links: ActiveAgentLink[] }>(
    `query ActiveAgentWalletLink($address: String!) {
       agent_wallet_links(
         where: { wallet_address: { _eq: $address }, status: { _eq: "active" } }
         limit: 1
       ) { id user_id }
     }`,
    { address },
  );
  return data.agent_wallet_links[0] ?? null;
}

/** Per-request lookup. Only active links are cached, so a new link works at once. */
export async function resolveAgentWalletLink(address: string): Promise<ActiveAgentLink | null> {
  const now = Date.now();
  const cached = cache.get(address);
  if (cached && cached.expiresAt > now) return cached.link;
  cache.delete(address);

  const startedAt = revision;
  const link = await findActiveAgentWalletLink(address);
  if (link && revision === startedAt) {
    if (cache.size >= MAX_CACHED_LINKS) cache.clear();
    // Counted from before the query, so the limit covers the lookup itself.
    cache.set(address, { link, expiresAt: now + LINK_CACHE_TTL_MS });
  }
  return link;
}

/** True when the address is registered as any person's own wallet. */
export async function isHumanWallet(address: string): Promise<boolean> {
  const data = await hasuraRequest<{ user_wallets: { id: string }[] }>(
    `query HumanWallet($address: String!) {
       user_wallets(where: { wallet_address: { _eq: $address } }, limit: 1) { id }
     }`,
    { address },
  );
  return data.user_wallets.length > 0;
}

export async function createAgentWalletLink(input: {
  tenantId: string;
  userId: string;
  address: string;
  label: string | null;
}): Promise<AgentWalletLink> {
  try {
    const data = await hasuraRequest<{ insert_agent_wallet_links_one: AgentWalletLink }>(
      `mutation LinkAgentWallet($object: agent_wallet_links_insert_input!) {
         insert_agent_wallet_links_one(object: $object) { ${FIELDS} }
       }`,
      {
        object: {
          tenant_id: input.tenantId,
          user_id: input.userId,
          wallet_address: input.address,
          label: input.label,
        },
      },
    );
    return data.insert_agent_wallet_links_one;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ApiError(409, 'AGENT_WALLET_ALREADY_LINKED', 'This wallet is already linked as an agent wallet.');
    }
    throw error;
  }
}

export async function listAgentWalletLinks(userId: string): Promise<AgentWalletLink[]> {
  const data = await hasuraRequest<{ agent_wallet_links: AgentWalletLink[] }>(
    `query AgentWalletLinks($userId: String!) {
       agent_wallet_links(
         where: { user_id: { _eq: $userId }, status: { _eq: "active" } }
         order_by: { created_at: desc }
       ) { ${FIELDS} }
     }`,
    { userId },
  );
  return data.agent_wallet_links;
}

/** Revokes the guest's own active link; null when there is none with that id. */
export async function revokeAgentWalletLink(userId: string, id: string): Promise<AgentWalletLink | null> {
  const data = await hasuraRequest<{ update_agent_wallet_links: { returning: AgentWalletLink[] } }>(
    `mutation RevokeAgentWallet($id: uuid!, $userId: String!, $now: timestamptz!) {
       update_agent_wallet_links(
         where: { id: { _eq: $id }, user_id: { _eq: $userId }, status: { _eq: "active" } }
         _set: { status: "revoked", revoked_at: $now }
       ) { returning { ${FIELDS} } }
     }`,
    { id, userId, now: new Date().toISOString() },
  );
  clearAgentLinkCache();
  return data.update_agent_wallet_links.returning[0] ?? null;
}
