"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePollarWallet } from "./PollarProvider";
import { useAuthUser } from "@/components/auth/hooks/auth.hook";

/**
 * Syncs a Pollar G-address to public.user_wallets via POST /api/auth/activate-wallet.
 *
 * The API verifies the Pollar session itself, so the request carries the
 * SDK's access token, which exists only once Pollar has verified the session.
 * Until then nothing is sent (the API would answer 400). Runs once per
 * Firebase user and address, with a fresh ID token from the live Firebase user.
 * One request runs at a time; when it ends, credentials that arrived meanwhile
 * are tried next, so a failed attempt never strands a newer Pollar token.
 */
type Credentials = {
  user: NonNullable<ReturnType<typeof useAuthUser>["user"]>;
  address: string;
  token: string;
};

const pairKey = ({ user, address }: Credentials) => `${user.uid}:${address}`;

export function usePollarWalletSync() {
  const { address, pollarAccessToken } = usePollarWallet();
  const { user } = useAuthUser();
  // The `${uid}:${address}` pair already synced.
  const synced = useRef<string | null>(null);
  // The newest usable credentials, and those of the request in flight.
  const latest = useRef<Credentials | null>(null);
  const inFlight = useRef<Credentials | null>(null);

  const syncLatest = useCallback(async () => {
    const credentials = latest.current;
    if (!credentials || inFlight.current) return;
    const key = pairKey(credentials);
    if (synced.current === key) return;
    inFlight.current = credentials;

    const apiUrl = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3002";
    try {
      const freshToken = await credentials.user.getIdToken();
      const response = await fetch(`${apiUrl}/api/auth/activate-wallet`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${freshToken}`,
        },
        body: JSON.stringify({
          address: credentials.address,
          pollarAccessToken: credentials.token,
        }),
      });

      if (!response.ok) {
        console.error("[pollar] wallet sync failed:", response.status);
      } else if (latest.current) {
        synced.current = key;
      }
    } catch (error) {
      console.error("[pollar] wallet sync failed:", error);
    } finally {
      inFlight.current = null;
    }

    // Credentials changed while this request ran: try them now. A pair that
    // just synced is skipped above, so a rotated token alone sends nothing.
    const next = latest.current;
    if (
      next &&
      (next.token !== credentials.token || pairKey(next) !== key || next.user !== credentials.user)
    ) {
      void syncLatest();
    }
  }, []);

  useEffect(() => {
    if (!user) {
      synced.current = null;
      latest.current = null;
      return;
    }
    if (!address || !pollarAccessToken) return;

    latest.current = { user, address, token: pollarAccessToken };
    void syncLatest();
  }, [address, pollarAccessToken, user, syncLatest]);
}
