import { ApiClientError, postAuthenticatedApi } from "@/lib/api/client";

type SignXdr = (xdr: string, networkPassphrase: string) => Promise<string>;

/**
 * Links a Stellar wallet to the signed-in account as its primary wallet. The
 * first time, the API asks for proof of ownership, so the user signs a
 * challenge; it moves no money. Later links need no signature.
 */
export async function linkWallet(walletAddress: string, sign: SignXdr, provider?: string): Promise<void> {
  const body = { walletAddress, chainType: "STELLAR", isPrimary: true, provider };
  try {
    await postAuthenticatedApi("/api/auth/sync-wallet", body);
  } catch (error) {
    const code = error instanceof ApiClientError ? (error.payload as { code?: string } | null)?.code : undefined;
    if (code !== "WALLET_PROOF_REQUIRED") throw error;

    const challenge = await postAuthenticatedApi<{ transaction: string; networkPassphrase: string }>(
      "/api/auth/sync-wallet/challenge",
      { walletAddress },
    );
    const signedChallenge = await sign(challenge.transaction, challenge.networkPassphrase);
    await postAuthenticatedApi("/api/auth/sync-wallet", { ...body, signedChallenge });
  }
}
