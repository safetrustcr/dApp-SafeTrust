import type { NotificationData } from "@/components/dashboard/RoleEscrowDashboard";

/** A row of public.escrow_transactions, the API's append-only lifecycle log. */
export type EscrowTransactionEvent = {
  id: string;
  engagement_id?: string | null;
  contract_id?: string | null;
  action: string;
  to_status?: string | null;
  tx_hash?: string | null;
  created_at: string;
};

/** The fields of public.escrows needed to work out what the user must do next. */
export type EscrowActionSource = {
  id: string;
  engagement_id?: string | null;
  contract_id?: string | null;
  status?: string | null;
  sender_address?: string | null;
  receiver_address?: string | null;
  created_at: string;
  updated_at?: string | null;
  apartment?: { name?: string | null } | null;
};

/** Who the signed-in user is: their own wallets (public.user_wallets) and whether they are an admin. */
export type NotificationViewer = {
  walletAddresses: ReadonlySet<string>;
  isAdmin: boolean;
};

// Same wording as the lifecycle chat messages (apps/api/src/services/conversation-events.ts).
const EVENTS: Record<string, { type: NotificationData["type"]; text: string }> = {
  initialize: { type: "milestone", text: "Escrow created. Waiting for the deposit." },
  fund: { type: "payment", text: "Deposit locked in escrow on Stellar." },
  mark_milestone_completed: { type: "milestone", text: "The host marked the stay as completed." },
  reconciler_mark_milestone_completed: { type: "milestone", text: "The host marked the stay as completed." },
  approve_milestone: { type: "milestone", text: "The guest approved the milestone." },
  release_funds: { type: "payment", text: "The deposit was released to the host." },
  dispute: { type: "alert", text: "A dispute was opened. The platform will review it." },
  resolve_dispute: { type: "payment", text: "The dispute was resolved." },
};

const MILESTONE_DONE = new Set(["mark_milestone_completed", "reconciler_mark_milestone_completed"]);

const escrowLabel = (engagementId?: string | null, contractId?: string | null) => {
  const id = engagementId || contractId;
  return id ? `Escrow ${id}` : "Escrow";
};

/** One notification per recorded lifecycle transaction. Hasura limits the rows to the user's escrows. */
export function transactionNotifications(
  events: EscrowTransactionEvent[],
  escrowIdByEngagement: Map<string, string> = new Map(),
): NotificationData[] {
  return events.flatMap((event) => {
    const known = EVENTS[event.action];
    if (!known) return [];
    return [{
      id: `tx:${event.id}`,
      type: known.type,
      message: `${escrowLabel(event.engagement_id, event.contract_id)}: ${known.text}`,
      timestamp: event.created_at,
      read: false,
      escrowId: event.engagement_id ? escrowIdByEngagement.get(event.engagement_id) : undefined,
    }];
  });
}

/**
 * What the signed-in user has to do next on each escrow. Their part comes from
 * their wallets, not a global role: the sender wallet is the guest (approver and
 * release signer), the receiver wallet is the host (service provider), and only
 * an admin (dispute resolver) is asked to resolve a dispute.
 */
export function pendingActionNotifications(
  escrows: EscrowActionSource[],
  viewer: NotificationViewer,
  events: EscrowTransactionEvent[] = [],
): NotificationData[] {
  const stayCompleted = new Set<string>();
  for (const event of events) {
    if (!MILESTONE_DONE.has(event.action)) continue;
    if (event.engagement_id) stayCompleted.add(event.engagement_id);
    if (event.contract_id) stayCompleted.add(event.contract_id);
  }

  return escrows.flatMap((escrow) => {
    const status = escrow.status?.toLowerCase();
    const isGuest = !!escrow.sender_address && viewer.walletAddresses.has(escrow.sender_address);
    const isHost = !!escrow.receiver_address && viewer.walletAddresses.has(escrow.receiver_address);
    const completed =
      (!!escrow.engagement_id && stayCompleted.has(escrow.engagement_id)) ||
      (!!escrow.contract_id && stayCompleted.has(escrow.contract_id));
    let task: string | null = null;

    if (isGuest && status === "pending_signature") task = "Sign the escrow transaction in your wallet";
    else if (isGuest && status === "created") task = "Fund this escrow";
    else if (isGuest && status === "funded" && completed) task = "Approve the completed stay";
    else if (isGuest && status === "milestone_approved") task = "Release the deposit";
    else if (isHost && status === "funded" && !completed) task = "Mark the stay as completed";
    else if (viewer.isAdmin && status === "disputed") task = "Resolve the dispute";

    if (!task) return [];
    const place = escrow.apartment?.name ? ` (${escrow.apartment.name})` : "";
    return [{
      id: `todo:${escrow.id}:${status}${completed ? ":stay-completed" : ""}`,
      type: "alert" as const,
      message: `${task}: ${escrowLabel(escrow.engagement_id, escrow.id)}${place}`,
      timestamp: escrow.updated_at ?? escrow.created_at,
      read: false,
      escrowId: escrow.id,
    }];
  });
}

/** Pending actions and lifecycle events for the dashboard, newest first. */
export function buildEscrowNotifications(
  escrows: EscrowActionSource[],
  events: EscrowTransactionEvent[],
  viewer: NotificationViewer,
): NotificationData[] {
  const escrowIdByEngagement = new Map(
    escrows.filter((e) => e.engagement_id).map((e) => [e.engagement_id as string, e.id]),
  );
  return [
    ...pendingActionNotifications(escrows, viewer, events),
    ...transactionNotifications(events, escrowIdByEngagement),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}
