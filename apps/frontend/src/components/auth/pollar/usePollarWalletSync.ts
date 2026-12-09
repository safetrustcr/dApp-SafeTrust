"use client";

import { useEffect, useRef } from "react";
import { usePollarWallet } from "./PollarProvider";
import { useAuthUser } from "@/components/auth/hooks/auth.hook";

/**
 * Syncs a Pollar G-address to public.user_wallets via POST /api/auth/activate-wallet.
 *
 * The API verifies the Pollar session itself, so the request carries the
 * SDK's access token, which exists only once Pollar has verified the session.
 * Until then nothing is sent (the API would answer 400). Runs once per
 * Firebase user and address, with a fresh ID token from the live Firebase user.
 */
export function usePollarWalletSync() {
  const { address, pollarAccessToken } = usePollarWallet();
  const { user } = useAuthUser();
  // `${uid}:${address}` pairs already synced, or being synced right now.
  const synced = useRef<string | null>(null);
  const inFlight = useRef<string | null>(null);

  useEffect(() => {
    if (!user) {
      synced.current = null;
      return;
    }
    if (!address || !pollarAccessToken) return;

    const key = `${user.uid}:${address}`;
    if (synced.current === key || inFlight.current === key) return;
    inFlight.current = key;

    const apiUrl = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3002";

    const syncWallet = async () => {
      try {
        const freshToken = await user.getIdToken();
        const response = await fetch(`${apiUrl}/api/auth/activate-wallet`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${freshToken}`,
          },
          body: JSON.stringify({ address, pollarAccessToken }),
        });

        if (!response.ok) {
          console.error("[pollar] wallet sync failed:", response.status);
          return;
        }

        synced.current = key;
      } catch (error) {
        console.error("[pollar] wallet sync failed:", error);
      } finally {
        if (inFlight.current === key) inFlight.current = null;
      }
    };

    void syncWallet();
  }, [address, pollarAccessToken, user]);
}
