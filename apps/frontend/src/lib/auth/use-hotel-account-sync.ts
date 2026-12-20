"use client";

import { useEffect } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { postAuthenticatedApi } from "@/lib/api/client";
import { HASURA_CLAIMS_NAMESPACE } from "@/lib/hotel-access";

const HOTEL_CLAIM = { MANAGER: "hotel_manager", STAFF: "hotel_staff" } as const;
type HotelRole = "GUEST" | keyof typeof HOTEL_CLAIM;

const syncedKey = (uid: string) => `hotel-account-synced:${uid}`;

/**
 * Mirrors the signed-in account and its wallet into the hotel side. Best
 * effort: a failure never interrupts sign-in and is retried on the next load.
 */
export async function syncHotelAccount(user: User): Promise<void> {
  try {
    if (sessionStorage.getItem(syncedKey(user.uid))) return;
    const { role } = await postAuthenticatedApi<{ role: HotelRole | null }>("/api/auth/sync-hotel-account");
    // Null: registration has not finished creating the account yet.
    if (!role) return;

    if (role !== "GUEST") {
      const { claims } = await user.getIdTokenResult();
      const hasura = claims[HASURA_CLAIMS_NAMESPACE] as { "x-hasura-allowed-roles"?: string[] } | undefined;
      if (!hasura?.["x-hasura-allowed-roles"]?.includes(HOTEL_CLAIM[role])) await user.getIdToken(true);
    }
    sessionStorage.setItem(syncedKey(user.uid), "1");
  } catch (error) {
    console.warn("[hotel-account] could not sync:", error instanceof Error ? error.message : error);
  }
}

/** Runs the sync once per browser session, however the user signed in. */
export function useHotelAccountSync(): void {
  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (user) void syncHotelAccount(user);
  }), []);
}
