import { hasuraRequest } from './hasura.js';
import { getHotelReservation, reservationIdOf } from './hotel-reservation-escrow.js';
import { notifyUser } from './push-notifications.js';

export type EscrowLifecycleEvent = {
  event_type:
    | 'escrow_created'
    | 'escrow_funded'
    | 'milestone_completed'
    | 'milestone_approved'
    | 'funds_released'
    | 'dispute_opened'
    | 'dispute_resolved';
  body: string;
  event_key: string;
};

export type LifecycleEventType = EscrowLifecycleEvent['event_type'];

type LifecycleContext = {
  contractId: string;
  action: string;
  toStatus: string;
  fromStatus?: string;
  txHash?: string | null;
  apartmentName?: string | null;
  amount?: string | number | null;
  asset?: string | null;
  /** The reason a party gave when opening a dispute (dispute events only). */
  reason?: string | null;
  /** A hotel booking is paid in full, so its messages say "payment". */
  hotel?: boolean;
};

type LifecycleEventRule = {
  readonly eventType: LifecycleEventType;
  readonly actions: readonly string[];
  readonly toStatuses: readonly string[];
  readonly transitions?: readonly { readonly from: string; readonly to: string }[];
};

// Rules are checked in order: order is precedence, and escrow_funded must stay
// last because milestone completion can also arrive with toStatus 'funded'.
const LIFECYCLE_EVENT_RULES: readonly LifecycleEventRule[] = [
  { eventType: 'escrow_created', actions: ['initialize'], toStatuses: ['created'] },
  { eventType: 'milestone_completed', actions: ['mark_milestone_completed'], toStatuses: [] },
  { eventType: 'milestone_approved', actions: ['approve_milestone'], toStatuses: ['milestone_approved'] },
  {
    eventType: 'funds_released',
    actions: ['release_funds'],
    toStatuses: [],
    transitions: [{ from: 'milestone_approved', to: 'completed' }],
  },
  { eventType: 'dispute_opened', actions: ['dispute'], toStatuses: ['disputed'] },
  { eventType: 'dispute_resolved', actions: ['resolve_dispute'], toStatuses: ['resolved'] },
  { eventType: 'escrow_funded', actions: ['fund'], toStatuses: ['funded'] },
];

type EventSignal = Pick<LifecycleContext, 'action' | 'toStatus' | 'fromStatus'>;

function ruleMatches(rule: LifecycleEventRule, { action, toStatus, fromStatus }: EventSignal): boolean {
  return (
    rule.actions.includes(action)
    || rule.toStatuses.includes(toStatus)
    || (rule.transitions?.some(
      (transition) => transition.from === fromStatus && transition.to === toStatus,
    ) ?? false)
  );
}

export function resolveLifecycleEventType(signal: EventSignal): LifecycleEventType | null {
  return LIFECYCLE_EVENT_RULES.find((rule) => ruleMatches(rule, signal))?.eventType ?? null;
}

const money = (context: LifecycleContext) => context.hotel ? 'payment' : 'deposit';

const LIFECYCLE_MESSAGES = {
  escrow_created: (context) =>
    `Escrow created for ${context.apartmentName || 'the apartment'}. Waiting for the ${money(context)}.`,
  milestone_completed: () => 'The host marked the stay as completed. Guest: review and approve.',
  milestone_approved: (context) =>
    `The guest approved the ${context.hotel ? 'stay' : 'milestone'}. The ${money(context)} can now be released.`,
  funds_released: (context) => `The ${money(context)} was released to the host.`,
  dispute_opened: (context) => {
    const reason = context.reason?.trim();
    const base = 'A dispute was opened. The platform will review it.';
    return reason ? `${base}\nReason: ${reason}` : base;
  },
  dispute_resolved: () => 'The dispute was resolved.',
  escrow_funded: (context) =>
    `${context.hotel ? 'Payment' : 'Deposit'} of ${context.amount ?? 'the confirmed amount'} ${context.asset || 'USDC'} is locked in escrow on Stellar Testnet.`,
} satisfies Record<LifecycleEventType, (context: LifecycleContext) => string>;

const STELLAR_EXPERT_TX = 'https://stellar.expert/explorer/testnet/tx/';

function withExplorerLink(message: string, txHash?: string | null): string {
  const hash = txHash?.trim();
  return hash ? `${message}\n${STELLAR_EXPERT_TX}${hash}` : message;
}

export function buildEventKey(
  contractId: string,
  eventType: LifecycleEventType,
): string {
  return `escrow:${contractId}:${eventType}`;
}

export function buildLifecycleEvent(context: LifecycleContext): EscrowLifecycleEvent | null {
  const event_type = resolveLifecycleEventType(context);
  if (!event_type) return null;
  return {
    event_type,
    body: withExplorerLink(LIFECYCLE_MESSAGES[event_type](context), context.txHash),
    event_key: buildEventKey(context.contractId, event_type),
  };
}

type ApartmentParticipants = {
  apartments: { id: string; name: string; owner_id: string }[];
  user_wallets: { user_id: string }[];
};

/**
 * Reuses a host/guest thread and links it to the escrow. `escrowId` is a
 * trustless_work_escrows id, which is what conversations.escrow_id references.
 */
export async function ensureEscrowConversation(params: {
  apartmentId: string;
  senderAddress: string;
  escrowId: string;
  /**
   * Agent events only: find/create the thread without replacing an existing
   * escrow link. Two bookings can share one apartment + host/guest pair;
   * relinking to the older booking would orphan the newer one's lifecycle
   * events, which find their conversation by escrow_id.
   */
  preserveExistingLink?: boolean;
}): Promise<{ id: string; apartmentName: string } | null> {
  const participants = await hasuraRequest<ApartmentParticipants>(
    `query EscrowConversationParticipants($apartmentId: uuid!, $walletAddress: String!) {
      apartments(where: { id: { _eq: $apartmentId } }, limit: 1) { id name owner_id }
      user_wallets(where: { wallet_address: { _eq: $walletAddress } }, limit: 1) { user_id }
    }`,
    { apartmentId: params.apartmentId, walletAddress: params.senderAddress },
  );
  const apartment = participants.apartments[0];
  const guestId = participants.user_wallets[0]?.user_id;
  if (!apartment || !guestId) {
    console.warn(`[escrow/events] skipped conversation link: apartment or registered guest wallet missing for escrow ${params.escrowId}`);
    return null;
  }

  const data = await hasuraRequest<{
    insert_conversations_one: { id: string } | null;
  }>(
    `mutation UpsertEscrowConversation($object: conversations_insert_input!) {
      insert_conversations_one(
        object: $object
        on_conflict: { constraint: conversations_unique_pair, update_columns: [${params.preserveExistingLink ? '' : 'escrow_id'}] }
      ) { id }
    }`,
    {
      object: {
        apartment_id: apartment.id,
        host_id: apartment.owner_id,
        guest_id: guestId,
        escrow_id: params.escrowId,
        status: 'active',
        tenant_id: 'safetrust',
      },
    },
  );

  if (data.insert_conversations_one) {
    return { id: data.insert_conversations_one.id, apartmentName: apartment.name };
  }
  if (!params.preserveExistingLink) return null;
  // Conflict with no update columns returns no row; the existing thread (and
  // its escrow link) is the one to post into.
  const existing = await hasuraRequest<{ conversations: { id: string }[] }>(
    `query ExistingEscrowConversation($apartmentId: uuid!, $hostId: String!, $guestId: String!) {
      conversations(
        where: { apartment_id: { _eq: $apartmentId }, host_id: { _eq: $hostId }, guest_id: { _eq: $guestId } }
        limit: 1
      ) { id }
    }`,
    { apartmentId: apartment.id, hostId: apartment.owner_id, guestId },
  );
  const conversation = existing.conversations[0];
  return conversation ? { id: conversation.id, apartmentName: apartment.name } : null;
}

/**
 * Opens (or finds) the thread between a hotel's owner and the guest of one
 * reservation. A missing account or a failed lookup only costs the chat
 * message: it must never stop a payment from being recorded.
 */
async function ensureHotelConversation(reservationId: string, escrowId: string): Promise<string | null> {
  try {
    const reservation = await getHotelReservation(reservationId);
    const hostId = reservation.room?.hotel.owner.firebase_uid;
    const guestId = reservation.guest?.firebase_uid;
    if (!hostId || !guestId || hostId === guestId) {
      console.warn(`[escrow/events] skipped conversation link: no host or guest account for reservation ${reservationId}`);
      return null;
    }
    const data = await hasuraRequest<{ insert_conversations_one: { id: string } | null }>(
      `mutation UpsertHotelConversation($object: conversations_insert_input!) {
        insert_conversations_one(
          object: $object
          on_conflict: { constraint: conversations_hotel_reservation_key, update_columns: [escrow_id] }
        ) { id }
      }`,
      {
        object: {
          hotel_reservation_id: reservationId,
          host_id: hostId,
          guest_id: guestId,
          escrow_id: escrowId,
          status: 'active',
          tenant_id: 'safetrust',
        },
      },
    );
    return data.insert_conversations_one?.id ?? null;
  } catch (error) {
    console.warn(`[escrow/events] could not link a conversation to reservation ${reservationId}:`, error instanceof Error ? error.message : error);
    return null;
  }
}

/** The reservation behind a hotel escrow, or null for an apartment's. */
const hotelReservationIdOf = (escrow: { engagement_id?: string | null } | undefined) =>
  escrow?.engagement_id ? reservationIdOf(escrow.engagement_id) : null;

export async function getEscrowConversationId(contractId: string): Promise<string | null> {
  const data = await hasuraRequest<{ escrows: { engagement_id: string }[]; trustlessWorkEscrows: { id: string }[] }>(
    `query EscrowIdForConversation($contractId: String!) {
      escrows(where: { contract_id: { _eq: $contractId } }, limit: 1) { engagement_id }
      trustlessWorkEscrows(where: { contractId: { _eq: $contractId } }, limit: 1) { id }
    }`,
    { contractId },
  );
  const escrowId = data.trustlessWorkEscrows[0]?.id;
  if (!escrowId) {
    console.warn(`[escrow/events] skipped lifecycle event: escrow record missing for ${contractId}`);
    return null;
  }
  const conversations = await hasuraRequest<{ conversations: { id: string }[] }>(
    `query ConversationForEscrow($escrowId: uuid!) {
      conversations(where: { escrow_id: { _eq: $escrowId } }, limit: 1) { id }
    }`,
    { escrowId },
  );
  const reservationId = hotelReservationIdOf(data.escrows[0]);
  const conversationId = conversations.conversations[0]?.id
    ?? (reservationId ? await ensureHotelConversation(reservationId, escrowId) : null);
  if (!conversationId) {
    console.warn(`[escrow/events] skipped lifecycle event: no conversation linked to escrow ${contractId}`);
    return null;
  }
  return conversationId;
}

export async function prepareEscrowLifecycleMessage(contextInput: LifecycleContext): Promise<{
  conversationId: string;
  event: EscrowLifecycleEvent;
} | null> {
  let context = contextInput;
  const eventType = resolveLifecycleEventType(context);
  if (!eventType) return null;

  if (eventType === 'escrow_created') {
    const data = await hasuraRequest<{
      escrows: { engagement_id: string; apartment_id: string | null; sender_address: string | null; amount: string | number; apartment: { name: string } | null }[];
      trustlessWorkEscrows: { id: string }[];
    }>(
      `query EscrowForCreatedEvent($contractId: String!) {
        escrows(where: { contract_id: { _eq: $contractId } }, limit: 1) {
          engagement_id apartment_id sender_address amount apartment { name }
        }
        trustlessWorkEscrows(where: { contractId: { _eq: $contractId } }, limit: 1) { id }
      }`,
      { contractId: context.contractId },
    );
    const escrow = data.escrows[0];
    const escrowId = data.trustlessWorkEscrows[0]?.id;
    if (escrow) context = { ...context, amount: context.amount ?? escrow.amount, apartmentName: escrow.apartment?.name ?? context.apartmentName };
    const reservationId = hotelReservationIdOf(escrow);
    if (escrowId && reservationId) {
      const conversationId = await ensureHotelConversation(reservationId, escrowId);
      const created = buildLifecycleEvent({ ...context, hotel: true, apartmentName: 'the hotel booking' });
      if (conversationId && created) return { conversationId, event: created };
    } else if (escrowId && escrow?.apartment_id && escrow.sender_address) {
      const conversation = await ensureEscrowConversation({
        apartmentId: escrow.apartment_id,
        senderAddress: escrow.sender_address,
        escrowId,
      });
      if (conversation) {
        const created = buildLifecycleEvent(context);
        if (created) return { conversationId: conversation.id, event: created };
      }
    }
    console.warn(`[escrow/events] skipped created event: conversation could not be linked for ${context.contractId}`);
    return null;
  }

  const [conversationId, escrowData, trustlessData] = await Promise.all([
    getEscrowConversationId(context.contractId),
    hasuraRequest<{ escrows: { amount: string | number; engagement_id: string }[] }>(
      `query EscrowEventAmount($contractId: String!) {
        escrows(where: { contract_id: { _eq: $contractId } }, limit: 1) { amount engagement_id }
      }`,
      { contractId: context.contractId },
    ),
    hasuraRequest<{ trustlessWorkEscrows: { assetCode: string }[] }>(
      `query EscrowEventAsset($contractId: String!) {
        trustlessWorkEscrows(where: { contractId: { _eq: $contractId } }, limit: 1) { assetCode }
      }`,
      { contractId: context.contractId },
    ),
  ]);
  context = {
    ...context,
    amount: context.amount ?? escrowData.escrows[0]?.amount,
    hotel: hotelReservationIdOf(escrowData.escrows[0]) !== null,
    asset: context.asset ?? trustlessData.trustlessWorkEscrows[0]?.assetCode,
  };
  const event = buildLifecycleEvent(context);
  return conversationId && event ? { conversationId, event } : null;
}

export function messageMutationFields(): string {
  return `insert_messages_one(
    object: $message
    on_conflict: { constraint: messages_conversation_event_key, update_columns: [] }
  ) { id }`;
}

export function messageMutationVariable(): string {
  return '$message: messages_insert_input!';
}

export function lifecycleMessageInput(
  conversationId: string,
  event: EscrowLifecycleEvent,
): Record<string, unknown> {
  return {
    conversation_id: conversationId,
    sender_id: 'safetrust-system',
    is_automated: true,
    event_type: event.event_type,
    event_key: event.event_key,
    body: event.body,
    tenant_id: 'safetrust',
  };
}
type PushParticipant = { id: string; first_name?: string | null } | null;
type ConversationPushParticipants = {
  conversations_by_pk: {
    host: PushParticipant;
    guest: PushParticipant;
  } | null;
};

function messageThreadPayload(conversationId: string, title: string, body: string, type: string) {
  return {
    title,
    body,
    url: `/dashboard/messages/${encodeURIComponent(conversationId)}`,
    tag: `conversation:${conversationId}`,
    type,
  };
}

export async function notifyManualMessageRecipient(
  conversationId: string,
  senderId: string,
): Promise<void> {
  if (process.env.PUSH_NOTIFICATIONS_ENABLED !== 'true') return;

  try {
    const data = await hasuraRequest<ConversationPushParticipants>(
      `query MessagePushParticipants($conversationId: uuid!) {
        conversations_by_pk(id: $conversationId) {
          host { id first_name }
          guest { id first_name }
        }
      }`,
      { conversationId },
    );
    const conversation = data.conversations_by_pk;
    if (!conversation) return;

    const recipient =
      conversation.host?.id === senderId
        ? conversation.guest
        : conversation.guest?.id === senderId
          ? conversation.host
          : null;
    if (!recipient) return;

    const sender =
      conversation.host?.id === senderId ? conversation.host : conversation.guest;
    const firstName = sender?.first_name?.trim().split(/\s+/)[0] || 'Someone';
    void notifyUser(
      recipient.id,
      messageThreadPayload(
        conversationId,
        'New message',
        `${firstName} sent you a message`,
        'message',
      ),
    );
  } catch {
    console.warn('[push] message recipient lookup failed', { userId: senderId });
  }
}

const LIFECYCLE_PUSH_COPY: Record<string, { title: string; body: string }> = {
  escrow_funded: { title: 'Escrow funded', body: 'Your booking deposit is secured' },
  milestone_approved: { title: 'Stay approved', body: 'The milestone was approved' },
  funds_released: { title: 'Funds released', body: 'The escrow was completed' },
  dispute_opened: { title: 'Dispute opened', body: 'An escrow is under review' },
  dispute_resolved: { title: 'Dispute resolved', body: 'Open SafeTrust to see the outcome' },
};

export async function notifyEscrowLifecycleParticipants(
  conversationId: string,
  eventType: string,
): Promise<void> {
  if (process.env.PUSH_NOTIFICATIONS_ENABLED !== 'true') return;

  const copy = LIFECYCLE_PUSH_COPY[eventType];
  if (!copy) return;

  try {
    const data = await hasuraRequest<ConversationPushParticipants>(
      `query EscrowEventPushParticipants($conversationId: uuid!) {
        conversations_by_pk(id: $conversationId) {
          host { id }
          guest { id }
        }
      }`,
      { conversationId },
    );
    const conversation = data.conversations_by_pk;
    if (!conversation) return;

    const payload = messageThreadPayload(conversationId, copy.title, copy.body, eventType);
    for (const participant of [conversation.host, conversation.guest]) {
      if (participant?.id) void notifyUser(participant.id, payload);
    }
  } catch {
    console.warn('[push] escrow participant lookup failed', { conversationId });
  }
}

/* ─────────────────────────── agent events (#652) ──────────────────────────
 * Automated messages for agent holds, bookings and deposit decisions (port
 * of backend-SafeTrust#946), plus a push to the guest so an approval request
 * is seen right away. Best-effort: a message failure never rolls back the
 * approval, hold or booking that triggered it.
 */

export type AgentEventType =
  | 'agent_hold_placed'
  | 'agent_booking_created'
  | 'agent_deposit_approved'
  | 'agent_deposit_declined';

export type AgentEventContext = {
  approvalId: string;
  engagementId: string;
  apartmentId: string | null;
  apartmentName?: string | null;
  guestId: string;
  senderAddress?: string | null;
  amount?: string | null;
  expiresAt?: string | null;
};

/** Message copy lives in one place so it can be translated later. */
export function buildAgentEvent(
  eventType: AgentEventType,
  context: AgentEventContext,
): { event_type: AgentEventType; body: string; event_key: string } {
  const apartment = context.apartmentName || 'the apartment';
  const bodies: Record<AgentEventType, string> = {
    agent_hold_placed: `Your assistant held ${apartment}${context.expiresAt ? ` until ${context.expiresAt}` : ''}.`,
    agent_booking_created: `Your assistant booked ${apartment}. The deposit is waiting for your approval.`,
    agent_deposit_approved: `Deposit of ${context.amount ?? 'the approved amount'} USDC approved. It is now in escrow.`,
    agent_deposit_declined: 'You declined the deposit. The booking was not completed.',
  };
  return {
    event_type: eventType,
    body: bodies[eventType],
    event_key: `agent:${context.approvalId}:${eventType}`,
  };
}

const AGENT_PUSH_COPY: Partial<Record<AgentEventType, { title: string; body: string }>> = {
  agent_booking_created: {
    title: 'Deposit approval needed',
    body: 'Your assistant booked a stay. Approve the deposit with your wallet.',
  },
  agent_deposit_approved: { title: 'Deposit approved', body: 'Your deposit is now in escrow.' },
  agent_deposit_declined: { title: 'Deposit declined', body: 'The booking was not completed.' },
};

/**
 * Posts the automated message into the guest–host conversation (when one can
 * be linked) and pushes the guest. Never throws.
 */
export async function postAgentEvent(eventType: AgentEventType, context: AgentEventContext): Promise<void> {
  const event = buildAgentEvent(eventType, context);
  try {
    if (context.apartmentId) {
      const escrowData = await hasuraRequest<{
        escrows: { contract_id: string; sender_address: string }[];
      }>(
        `query AgentEventEscrow($engagementId: String!) {
           escrows(where: { engagement_id: { _eq: $engagementId } }, limit: 1) { contract_id sender_address }
         }`,
        { engagementId: context.engagementId },
      );
      const contractId = escrowData.escrows[0]?.contract_id;
      // Callers do not pass the guest's wallet; resolve it from the escrow so
      // the conversation message is not silently skipped.
      const senderAddress = context.senderAddress ?? escrowData.escrows[0]?.sender_address;
      const tw = contractId
        ? await hasuraRequest<{ trustlessWorkEscrows: { id: string }[] }>(
            `query AgentEventTrustlessEscrow($contractId: String!) {
               trustlessWorkEscrows(where: { contractId: { _eq: $contractId } }, limit: 1) { id }
             }`,
            { contractId },
          )
        : null;
      const escrowId = tw?.trustlessWorkEscrows[0]?.id;
      if (escrowId && senderAddress) {
        const conversation = await ensureEscrowConversation({
          apartmentId: context.apartmentId,
          senderAddress,
          escrowId,
          preserveExistingLink: true,
        });
        if (conversation) {
          await hasuraRequest(
            `mutation InsertAgentEventMessage($message: messages_insert_input!) {
               ${messageMutationFields()}
             }`,
            {
              message: {
                conversation_id: conversation.id,
                sender_id: context.guestId,
                is_automated: true,
                event_type: event.event_type,
                event_key: event.event_key,
                body: event.body,
                tenant_id: 'safetrust',
              },
            },
          );
        }
      }
    }
  } catch (error) {
    console.warn(`[agent/events] could not post ${eventType} for approval ${context.approvalId}:`, error instanceof Error ? error.message : error);
  }

  const push = AGENT_PUSH_COPY[eventType];
  if (push) {
    void notifyUser(context.guestId, {
      ...push,
      url: `/dashboard/agent/approvals/${encodeURIComponent(context.approvalId)}`,
      tag: `agent-approval:${context.approvalId}`,
      type: eventType,
    });
  }
}
