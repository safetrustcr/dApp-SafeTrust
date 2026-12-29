import { AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { hasuraRequest } from '../../services/hasura.js';
import { syncHotelWallet } from '../../services/hotel-provisioning.js';
import { createWalletLinkChallenge, provesWalletOwnership } from '../../services/wallet-link.js';

type ApiResponse<T = unknown> = {
  status(code: number): {
    json(body: T): ApiResponse<T>;
  };
  json(body: T): ApiResponse<T>;
};

type SyncWalletBody = {
  walletAddress: string;
  chainType: 'STELLAR';
  isPrimary?: boolean;
  provider?: 'freighter' | 'pollar' | 'albedo' | string;
  /** SEP-10 challenge signed by the wallet; required the first time it is linked. */
  signedChallenge?: string;
};

type SyncWalletResponse = {
  wallet: {
    id: string;
    wallet_address: string;
    chain_type: string;
    is_primary: boolean;
    provider: string | null;
  };
};

/**
 * POST /api/auth/sync-wallet
 *
 * Upserts a Stellar wallet address for the authenticated user.
 * Called after Freighter connects or after Pollar activates a wallet.
 *
 * A new wallet needs proof of ownership (signedChallenge): this address is where
 * a host gets paid, and linking it blocks everyone else from linking it.
 *
 * Idempotent — uses ON CONFLICT on wallet_address to update is_primary.
 * When isPrimary is true, the same Hasura mutation first demotes the user's
 * current primary wallet so the change is atomic.
 */
export const syncWalletHandler = async (
req: AuthenticatedRequest & { body: SyncWalletBody; }, res: ApiResponse<SyncWalletResponse | { error: string; code?: string; }>, next: unknown): Promise<ApiResponse<SyncWalletResponse | { error: string; code?: string; }>> => {
  const { uid } = req.user;
  const { walletAddress, chainType, isPrimary = false, provider, signedChallenge } = req.body;

  if (!walletAddress) {
    return res.status(400).json({ error: 'Missing required field: walletAddress' });
  }

  if (chainType !== 'STELLAR') {
    return res.status(400).json({ error: 'chainType must be STELLAR' });
  }

  // Basic Stellar address validation (G-address, 56 chars)
  if (!walletAddress.startsWith('G') || walletAddress.length !== 56) {
    return res.status(400).json({
      error: 'Invalid Stellar wallet address — must be a 56-character G-address',
    });
  }

  try {
    const { user_wallets: [existing], agent_wallet_links: agentLinks } = await hasuraRequest<{
      user_wallets: Array<{ user_id: string; provider: string }>;
      agent_wallet_links?: Array<{ id: string }>;
    }>(
      `query WalletOwner($address: String!) {
        user_wallets(where: { wallet_address: { _eq: $address } }, limit: 1) { user_id provider }
        agent_wallet_links(where: { wallet_address: { _eq: $address }, status: { _eq: "active" } }, limit: 1) { id }
      }`,
      { address: walletAddress },
    );
    if (existing && existing.user_id !== uid) {
      return res.status(409).json({ code: 'WALLET_ALREADY_LINKED', error: 'This wallet is linked to another account.' });
    }
    if (!existing && agentLinks?.length) {
      return res.status(409).json({ code: 'WALLET_IS_AGENT_WALLET', error: 'This wallet is linked as an agent wallet.' });
    }
    if (!existing && !(signedChallenge && await provesWalletOwnership(walletAddress, signedChallenge))) {
      return res.status(403).json({ code: 'WALLET_PROOF_REQUIRED', error: 'Sign the request in your wallet to prove it is yours.' });
    }
    // Only Pollar activation may record 'pollar'; the column accepts no other names.
    const savedProvider = existing?.provider ?? (provider === 'freighter' ? 'freighter' : 'external');

    const data = await hasuraRequest<{
      insert_user_wallets_one: {
        id: string;
        wallet_address: string;
        chain_type: string;
        is_primary: boolean;
        provider: string | null;
      } | null;
    }>(
      `mutation SyncWallet(
        $userId: String!
        $walletAddress: String!
        $chainType: String!
        $isPrimary: Boolean!
        $provider: String
      ) {
        update_user_wallets(
          where: { user_id: { _eq: $userId }, is_primary: { _eq: true } }
          _set: { is_primary: false }
        ) @include(if: $isPrimary) {
          affected_rows
        }
        insert_user_wallets_one(
          object: {
            user_id: $userId
            wallet_address: $walletAddress
            chain_type: $chainType
            is_primary: $isPrimary
            provider: $provider
          }
          on_conflict: {
            constraint: unique_wallet_address
            update_columns: [is_primary, provider]
            where: { user_id: { _eq: $userId } }
          }
        ) {
          id
          wallet_address
          chain_type
          is_primary
          provider
        }
      }`,
      { userId: uid, walletAddress, chainType, isPrimary, provider: savedProvider }
    );

    const wallet = data.insert_user_wallets_one;
    // Another account linked the same wallet between the check and the write.
    if (!wallet) {
      return res.status(409).json({ code: 'WALLET_ALREADY_LINKED', error: 'This wallet is linked to another account.' });
    }

    // Mirror the verified wallet into the hotel tenant so hotel escrow can
    // find the guest's wallet for reservation payments. Best-effort:
    // public.user_wallets is the source of truth for the SafeTrust tenant.
    try {
      await syncHotelWallet(
        {
          firebaseUid: uid,
          email: String(req.user.email ?? ''),
          emailVerified: req.user.email_verified === true,
        },
        walletAddress,
        isPrimary,
      );
    } catch (hotelError) {
      console.warn(
        '[auth/sync-wallet] hotel wallet mirror failed — continuing with public wallet only:',
        hotelError instanceof Error ? hotelError.message : hotelError,
      );
    }

    console.log(
      `[auth/sync-wallet] ✅ wallet synced — userId: ${uid}, ` +
      `address: ${walletAddress.slice(0, 8)}..., provider: ${provider ?? 'unknown'}`
    );

    return res.status(200).json({ wallet });
  } catch (error) {
    console.error('[auth/sync-wallet] ❌ error:', error);
    return res.status(500).json({ error: 'Failed to sync wallet' });
  }
};

/** POST /api/auth/sync-wallet/challenge — the transaction to sign before linking a wallet. */
export const walletLinkChallengeHandler = (
  req: AuthenticatedRequest,
  res: ApiResponse<{ transaction: string; networkPassphrase: string } | { error: string }>,
) => {
  const { walletAddress } = req.body ?? {};
  try {
    return res.status(200).json(createWalletLinkChallenge(walletAddress));
  } catch (error) {
    if (error instanceof TypeError) {
      return res.status(400).json({ error: 'A valid Stellar address is required' });
    }
    console.error('[auth/sync-wallet] ❌ could not create challenge:', error);
    return res.status(500).json({ error: 'Wallet linking is not configured' });
  }
};

export const getPrimaryWalletHandler = async (
  req: AuthenticatedRequest,
  res: ApiResponse<{ primaryWallet: string | null } | { error: string }>,
): Promise<ApiResponse<{ primaryWallet: string | null } | { error: string }>> => {
  const { uid } = req.user;
  try {
    const data = await hasuraRequest<{
      user_wallets: Array<{ wallet_address: string }>;
    }>(
      `query CallerPrimaryWallet($uid: String!) {
        user_wallets(
          where: { user_id: { _eq: $uid }, is_primary: { _eq: true } }
          limit: 1
        ) {
          wallet_address
        }
      }`,
      { uid },
    );
    const primaryWallet = data.user_wallets?.[0]?.wallet_address ?? null;
    return res.status(200).json({ primaryWallet });
  } catch (error) {
    console.error('[auth/sync-wallet] ❌ error fetching primary wallet:', error);
    return res.status(500).json({ error: 'Failed to fetch primary wallet' });
  }
};

