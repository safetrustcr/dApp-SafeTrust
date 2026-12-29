import type { Request, Response } from 'express';
import { getAuth }                 from 'firebase-admin/auth';
import { executeGraphQL }          from '../../lib/hasura.js';
import { isAgentToken }            from '../../middleware/require-actor.js';
import { syncHotelWallet }         from '../../services/hotel-provisioning.js';

const POLLAR_VERIFY_URL = 'https://server.api.pollar.xyz/v1/tokens/verify';

const CLAIM_WALLET_ACTIVATION_REQUEST = `
  mutation ClaimPollarWalletActivationRequest($userId: String!) {
    claimPollarWalletActivationRequest(args: { p_user_id: $userId }) {
      generation
    }
  }
`;

const ACTIVATE_WALLET = `
  mutation ActivatePollarWallet(
    $userId: String!
    $address: String!
    $generation: bigint!
  ) {
    activatePollarWallet(args: {
      p_user_id: $userId
      p_address: $address
      p_generation: $generation
    }) {
      generation
      result
      wallet_id
    }
  }
`;

export const activateWalletHandler = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    // ── 1. Verify Firebase token ──────────────────────────────────────────
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing or malformed Bearer token' });
    }

    if (!process.env.POLLAR_SECRET_KEY) {
      return res.status(500).json({ error: 'Pollar is not configured on this server' });
    }

    const idToken = authHeader.split(' ')[1];

    let decodedToken;
    try {
      decodedToken = await getAuth().verifyIdToken(idToken);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired Firebase token' });
    }

    if (isAgentToken(decodedToken)) {
      return res.status(403).json({ code: 'AGENT_SESSION_FORBIDDEN', error: 'An agent session cannot use this route' });
    }

    const uid = decodedToken.uid;

    const requestBody = req.body as {
      address?: unknown;
      pollarAccessToken?: unknown;
    } | undefined;
    const address = requestBody?.address;
    const pollarAccessToken = requestBody?.pollarAccessToken;

    if (
      typeof address !== 'string' ||
      !address ||
      typeof pollarAccessToken !== 'string' ||
      !pollarAccessToken
    ) {
      return res.status(400).json({ error: 'A wallet address and Pollar access token are required' });
    }

    const requestData = await executeGraphQL<{
      claimPollarWalletActivationRequest: Array<{ generation: number | string }>;
    }>(CLAIM_WALLET_ACTIVATION_REQUEST, { userId: uid });
    const activationRequest = requestData.claimPollarWalletActivationRequest[0];

    if (!activationRequest) {
      throw new Error('Hasura did not return a wallet activation request');
    }

    // ── 2. Verify the SDK session and its wallet with Pollar ───────────────
    let pollarBody: {
      success?: boolean;
      content?: { wallet?: { address?: string | null } };
    };

    try {
      const pollarRes = await fetch(POLLAR_VERIFY_URL, {
        method:  'POST',
        redirect: 'error',
        headers: {
          'Content-Type':     'application/json',
          'x-pollar-api-key': process.env.POLLAR_SECRET_KEY,
        },
        body: JSON.stringify({ token: pollarAccessToken }),
      });

      if (!pollarRes.ok) {
        console.error(`[activate-wallet] Pollar token verification failed: ${pollarRes.status}`);
        return res.status(pollarRes.status === 401 || pollarRes.status === 403 ? 401 : 502)
          .json({ error: 'Pollar session verification failed' });
      }

      pollarBody = await pollarRes.json() as typeof pollarBody;
    } catch (err) {
      console.error('[activate-wallet] Pollar verification request failed:', err);
      return res.status(502).json({ error: 'Pollar session verification failed' });
    }

    if (!pollarBody.success || pollarBody.content?.wallet?.address !== address) {
      return res.status(403).json({ error: 'Wallet address does not match the authenticated Pollar wallet' });
    }

    // ── 3. Persist only the verified wallet address ────────────────────────
    const walletData = await executeGraphQL<{
      activatePollarWallet: Array<{
        generation: number | string;
        result: 'activated' | 'conflict' | 'superseded';
        wallet_id: string | null;
      }>;
    }>(ACTIVATE_WALLET, {
      userId: uid,
      address,
      generation: activationRequest.generation,
    });
    const activationResult = walletData.activatePollarWallet[0];

    if (activationResult?.result === 'conflict') {
      return res.status(409).json({ error: 'Wallet address is already associated with another user' });
    }

    if (activationResult?.result === 'superseded') {
      return res.status(409).json({ error: 'A newer wallet activation request superseded this one' });
    }

    if (activationResult?.result !== 'activated' || !activationResult.wallet_id) {
      throw new Error('Hasura did not activate the verified wallet');
    }

    // Mirror the Pollar-provisioned wallet into the hotel tenant so hotel
    // escrow can pay this guest. Best-effort; public.user_wallets remains
    // the source of truth and the activation must not fail because the
    // hotel tenant is unavailable.
    try {
      await syncHotelWallet(
        { firebaseUid: uid, email: decodedToken.email ?? '', emailVerified: decodedToken.email_verified === true },
        address,
        true,
      );
    } catch (hotelError) {
      console.warn(
        '[activate-wallet] hotel wallet mirror failed — continuing with public wallet only:',
        hotelError instanceof Error ? hotelError.message : hotelError,
      );
    }

    console.log(`[activate-wallet] ✅ wallet activated — uid: ${uid}, address: ${address.slice(0, 8)}...`);

    return res.status(200).json({
      address,
      walletId: activationResult.wallet_id,
    });

  } catch (err) {
    console.error('[activate-wallet] ❌ error:', err);
    return res.status(500).json({ error: 'Database sync failed' });
  }
};
