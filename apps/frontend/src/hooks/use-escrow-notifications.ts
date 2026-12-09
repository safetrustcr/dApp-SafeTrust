"use client";

import { useCallback, useMemo } from "react";
import { useQuery } from "@apollo/client";
import type { NotificationData } from "@/components/dashboard/RoleEscrowDashboard";
import {
  buildEscrowNotifications,
  type EscrowActionSource,
  type EscrowTransactionEvent,
} from "@/lib/escrow-notifications";
import { useSessionView } from "@/lib/session/use-session-view";
import { GET_ESCROWS, GET_ESCROW_NOTIFICATIONS } from "@/graphql/queries/escrow-queries";

/** Same variables as the escrow dashboard, so both read one cached result. */
export const NOTIFICATION_ESCROW_VARIABLES = { limit: 100, offset: 0 } as const;
const NOTIFICATION_EVENT_LIMIT = 50;
const POLL_INTERVAL_MS = 15000;

type EscrowNotificationsQuery = {
  escrow_transactions?: EscrowTransactionEvent[];
  user_wallets?: Array<{ wallet_address: string }>;
};

type EscrowsQuery = { escrows?: EscrowActionSource[] };

/**
 * The signed-in user's escrow notifications: what they must do next on each
 * escrow, and the lifecycle events Hasura lets them see, newest first.
 */
export function useEscrowNotifications(): {
  notifications: NotificationData[];
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
} {
  const { roles } = useSessionView();
  const isAdmin = roles.includes("admin");

  const escrowsQuery = useQuery<EscrowsQuery>(GET_ESCROWS, {
    variables: NOTIFICATION_ESCROW_VARIABLES,
  });
  const eventsQuery = useQuery<EscrowNotificationsQuery>(GET_ESCROW_NOTIFICATIONS, {
    variables: { limit: NOTIFICATION_EVENT_LIMIT },
    pollInterval: POLL_INTERVAL_MS,
  });

  const escrowRows = escrowsQuery.data?.escrows;
  const eventsData = eventsQuery.data;
  const notifications = useMemo(
    () =>
      buildEscrowNotifications(escrowRows ?? [], eventsData?.escrow_transactions ?? [], {
        walletAddresses: new Set(
          (eventsData?.user_wallets ?? []).map((w) => w.wallet_address),
        ),
        isAdmin,
      }),
    [escrowRows, eventsData, isAdmin],
  );

  const { refetch: refetchEscrows } = escrowsQuery;
  const { refetch: refetchEvents } = eventsQuery;
  const refetch = useCallback(async () => {
    await Promise.all([
      refetchEscrows().catch(() => {}),
      refetchEvents().catch(() => {}),
    ]);
  }, [refetchEscrows, refetchEvents]);

  return {
    notifications,
    loading: (escrowsQuery.loading && !escrowsQuery.data) || (eventsQuery.loading && !eventsQuery.data),
    error: escrowsQuery.error ?? eventsQuery.error ?? null,
    refetch,
  };
}
