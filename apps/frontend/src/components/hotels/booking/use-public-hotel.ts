"use client";

import { useEffect, useState } from "react";
import type { PublicRentalProperty } from "@safetrust/types";
import { fetchPublicHotel } from "@/lib/api/listings";

/** One public hotel with its rooms, from apps/api. */
export function usePublicHotel(hotelId: string) {
  const [hotel, setHotel] = useState<PublicRentalProperty | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setHotel(null);
    setLoading(true);
    setError("");
    fetchPublicHotel(hotelId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setHotel(result);
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setError(
          failure instanceof TypeError
            ? "Cannot reach the SafeTrust API. Check that the API server is running."
            : failure instanceof Error
              ? failure.message
              : "Unable to load this hotel.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [hotelId]);

  return { hotel, loading, error };
}
