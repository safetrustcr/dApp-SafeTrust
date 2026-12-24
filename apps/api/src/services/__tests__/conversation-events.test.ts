import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn() }));
vi.mock('../hotel-reservation-escrow.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getHotelReservation: vi.fn(),
}));
vi.mock('../push-notifications.js', () => ({ notifyUser: vi.fn() }));

import { hasuraRequest } from '../hasura.js';
import { getHotelReservation } from '../hotel-reservation-escrow.js';
import { notifyUser } from '../push-notifications.js';
import type { LifecycleEventType } from '../conversation-events.js';
import {
  buildEventKey,
  buildLifecycleEvent,
  getEscrowConversationId,
  messageMutationFields,
  notifyEscrowLifecycleParticipants,
  notifyManualMessageRecipient,
  postAgentEvent,
  resolveLifecycleEventType,
} from '../conversation-events.js';

const requestMock = vi.mocked(hasuraRequest);

describe('escrow lifecycle conversation events', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PUSH_NOTIFICATIONS_ENABLED = 'false';
  });

  it.each([
    ['initialize', 'created', 'escrow_created', 'Escrow created for Lake House. Waiting for the deposit.'],
    ['fund', 'funded', 'escrow_funded', 'Deposit of 950 USDC is locked in escrow on Stellar Testnet.'],
    ['mark_milestone_completed', 'funded', 'milestone_completed', 'The host marked the stay as completed. Guest: review and approve.'],
    ['approve_milestone', 'milestone_approved', 'milestone_approved', 'The guest approved the milestone. The deposit can now be released.'],
    ['release_funds', 'completed', 'funds_released', 'The deposit was released to the host.'],
    ['dispute', 'disputed', 'dispute_opened', 'A dispute was opened. The platform will review it.'],
    ['resolve_dispute', 'resolved', 'dispute_resolved', 'The dispute was resolved.'],
  ])('maps %s to %s', (action, toStatus, event_type, body) => {
    const event = buildLifecycleEvent({
      contractId: 'C123',
      action,
      toStatus,
      apartmentName: 'Lake House',
      amount: 950,
      asset: 'USDC',
    });
    expect(event).toMatchObject({ event_type, body });
  });

  it('resolves lifecycle precedence, transition, and unsupported signals consistently', () => {
    const cases: {
      action: string;
      toStatus: string;
      fromStatus?: string;
      expected: LifecycleEventType | null;
    }[] = [
      {
        action: 'mark_milestone_completed',
        toStatus: 'completed',
        expected: 'milestone_completed',
      },
      { action: 'initialize', toStatus: 'funded', expected: 'escrow_created' },
      { action: 'reconciler_fund', toStatus: 'funded', expected: 'escrow_funded' },
      { action: 'approve_milestone', toStatus: 'milestone_approved', expected: 'milestone_approved' },
      { action: 'unknown', toStatus: 'completed', fromStatus: 'milestone_approved', expected: 'funds_released' },
      { action: 'dispute', toStatus: 'disputed', expected: 'dispute_opened' },
      { action: 'resolve_dispute', toStatus: 'resolved', expected: 'dispute_resolved' },
      { action: 'unknown', toStatus: 'completed', fromStatus: 'resolved', expected: null },
      { action: 'unknown', toStatus: 'completed', expected: null },
      { action: 'unknown', toStatus: 'unknown', expected: null },
    ];
    const eventTypes = new Set<LifecycleEventType>();

    for (const { expected, ...signal } of cases) {
      const eventType = resolveLifecycleEventType(signal);
      expect(eventType).toBe(expected);
      expect(
        buildLifecycleEvent({ contractId: 'C123', ...signal })?.event_type ?? null,
      ).toBe(expected);
      if (eventType) eventTypes.add(eventType);
    }

    expect(eventTypes).toEqual(
      new Set<LifecycleEventType>([
        'escrow_created',
        'escrow_funded',
        'milestone_completed',
        'milestone_approved',
        'funds_released',
        'dispute_opened',
        'dispute_resolved',
      ]),
    );
  });

  it('omits blank reasons and trims explorer transaction hashes', () => {
    expect(
      buildLifecycleEvent({
        contractId: 'C123',
        action: 'dispute',
        toStatus: 'disputed',
        reason: '  ',
      })?.body,
    ).toBe('A dispute was opened. The platform will review it.');

    expect(
      buildLifecycleEvent({
        contractId: 'C123',
        action: 'fund',
        toStatus: 'funded',
        txHash: '   ',
      })?.body,
    ).toBe('Deposit of the confirmed amount USDC is locked in escrow on Stellar Testnet.');

    expect(
      buildLifecycleEvent({
        contractId: 'C123',
        action: 'fund',
        toStatus: 'funded',
        txHash: '  abc123  ',
      })?.body,
    ).toBe(
      'Deposit of the confirmed amount USDC is locked in escrow on Stellar Testnet.\nhttps://stellar.expert/explorer/testnet/tx/abc123',
    );
  });

  it.each([
    ['initialize', 'created', 'Escrow created for the apartment. Waiting for the payment.'],
    ['approve_milestone', 'milestone_approved', 'The guest approved the stay. The payment can now be released.'],
    ['release_funds', 'completed', 'The payment was released to the host.'],
  ])('uses hotel payment and stay wording for %s', (action, toStatus, body) => {
    expect(
      buildLifecycleEvent({
        contractId: 'C123',
        action,
        toStatus,
        hotel: true,
      })?.body,
    ).toBe(body);
  });

  it('puts the reason a party gave into the dispute message', () => {
    const event = buildLifecycleEvent({
      contractId: 'C123',
      action: 'dispute',
      toStatus: 'disputed',
      reason: 'Property not as described: no hot water',
    });
    expect(event?.body).toBe('A dispute was opened. The platform will review it.\nReason: Property not as described: no hot water');
  });

  it('builds a stable event key from contract id and type', () => {
    expect(buildEventKey('C123', 'escrow_funded')).toBe('escrow:C123:escrow_funded');
  });

  it('adds a Testnet explorer link when the transaction hash is known', () => {
    const event = buildLifecycleEvent({ contractId: 'C123', action: 'fund', toStatus: 'funded', txHash: 'abc123' });
    expect(event?.body).toContain('https://stellar.expert/explorer/testnet/tx/abc123');
  });

  it('ignores a duplicate event by using the conversation event unique constraint', () => {
    expect(messageMutationFields()).toContain(
      'on_conflict: { constraint: messages_conversation_event_key, update_columns: [] }',
    );
  });

  it('skips and logs a transition when no escrow conversation is linked', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    requestMock
      .mockResolvedValueOnce({ escrows: [{ engagement_id: 'apt' }], trustlessWorkEscrows: [{ id: 'e-1' }] } as never)
      .mockResolvedValueOnce({ conversations: [] } as never);

    await expect(getEscrowConversationId('C123')).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  describe('hotel bookings', () => {
    const hotelEscrow = () => requestMock
      .mockResolvedValueOnce({ escrows: [{ engagement_id: 'hotel:r-1' }], trustlessWorkEscrows: [{ id: 'e-1' }] } as never)
      .mockResolvedValueOnce({ conversations: [] } as never);
    const reservation = (guest: string | null, host: string | null) =>
      vi.mocked(getHotelReservation).mockResolvedValueOnce({
        guest: { firebase_uid: guest },
        room: { hotel: { owner: { firebase_uid: host } } },
      } as never);

    it('opens a thread between the guest and the hotel owner', async () => {
      hotelEscrow();
      reservation('guest-1', 'host-1');
      requestMock.mockResolvedValueOnce({ insert_conversations_one: { id: 'conversation-1' } } as never);

      await expect(getEscrowConversationId('C123')).resolves.toBe('conversation-1');
      expect(requestMock).toHaveBeenLastCalledWith(
        expect.stringContaining('conversations_hotel_reservation_key'),
        { object: expect.objectContaining({ hotel_reservation_id: 'r-1', host_id: 'host-1', guest_id: 'guest-1', escrow_id: 'e-1' }) },
      );
    });

    it('never blocks a payment when the thread cannot be opened', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      hotelEscrow();
      reservation('guest-1', null);
      await expect(getEscrowConversationId('C123')).resolves.toBeNull();

      hotelEscrow();
      reservation('guest-1', 'host-1');
      requestMock.mockRejectedValueOnce(new Error('foreign key violation'));
      await expect(getEscrowConversationId('C123')).resolves.toBeNull();
      warn.mockRestore();
    });

    it('calls the money a payment', () => {
      expect(buildLifecycleEvent({ contractId: 'C1', action: 'fund', toStatus: 'funded', amount: 2, hotel: true })?.body)
        .toBe('Payment of 2 USDC is locked in escrow on Stellar Testnet.');
    });
  });

  it('notifies only the other conversation participant for a manual message', async () => {
    process.env.PUSH_NOTIFICATIONS_ENABLED = 'true';
    requestMock.mockResolvedValueOnce({
      conversations_by_pk: {
        host: { id: 'host-1', first_name: 'Host Name' },
        guest: { id: 'guest-1', first_name: 'Guest Name' },
      },
    } as never);

    await notifyManualMessageRecipient('conversation-1', 'guest-1');

    expect(notifyUser).toHaveBeenCalledTimes(1);
    expect(notifyUser).toHaveBeenCalledWith('host-1', {
      title: 'New message',
      body: 'Guest sent you a message',
      url: '/dashboard/messages/conversation-1',
      tag: 'conversation:conversation-1',
      type: 'message',
    });
  });

  it.each([
    ['escrow_funded', 'Escrow funded', 'Your booking deposit is secured'],
    ['milestone_approved', 'Stay approved', 'The milestone was approved'],
    ['funds_released', 'Funds released', 'The escrow was completed'],
    ['dispute_opened', 'Dispute opened', 'An escrow is under review'],
    ['dispute_resolved', 'Dispute resolved', 'Open SafeTrust to see the outcome'],
  ])('sends privacy-safe %s notifications to both participants', async (eventType, title, body) => {
    process.env.PUSH_NOTIFICATIONS_ENABLED = 'true';
    requestMock.mockResolvedValueOnce({
      conversations_by_pk: {
        host: { id: 'host-1' },
        guest: { id: 'guest-1' },
      },
    } as never);

    await notifyEscrowLifecycleParticipants('conversation-1', eventType);

    expect(notifyUser).toHaveBeenNthCalledWith(1, 'host-1', {
      title,
      body,
      url: '/dashboard/messages/conversation-1',
      tag: 'conversation:conversation-1',
      type: eventType,
    });
    expect(notifyUser).toHaveBeenNthCalledWith(2, 'guest-1', {
      title,
      body,
      url: '/dashboard/messages/conversation-1',
      tag: 'conversation:conversation-1',
      type: eventType,
    });
  });

  it('posts agent events without replacing an existing conversation escrow link', async () => {
    requestMock
      // AgentEventEscrow
      .mockResolvedValueOnce({ escrows: [{ contract_id: 'C123', sender_address: 'GUESTWALLET' }] } as never)
      // AgentEventTrustlessEscrow
      .mockResolvedValueOnce({ trustlessWorkEscrows: [{ id: 'tw-1' }] } as never)
      // EscrowConversationParticipants
      .mockResolvedValueOnce({
        apartments: [{ id: 'apt-1', name: 'Lake House', owner_id: 'host-1' }],
        user_wallets: [{ user_id: 'guest-1' }],
      } as never)
      // Upsert conflicts with no update columns -> no row returned
      .mockResolvedValueOnce({ insert_conversations_one: null } as never)
      // Existing thread lookup
      .mockResolvedValueOnce({ conversations: [{ id: 'conv-1' }] } as never)
      // Message insert
      .mockResolvedValueOnce({ insert_messages_one: { id: 'msg-1' } } as never);

    await postAgentEvent('agent_deposit_declined', {
      approvalId: 'approval-1',
      engagementId: 'eng-1',
      apartmentId: 'apt-1',
      guestId: 'guest-1',
    });

    const upsert = String(requestMock.mock.calls[3][0]);
    expect(upsert).toContain('update_columns: []');
    expect(upsert).not.toContain('update_columns: [escrow_id]');
    const messageVars = requestMock.mock.calls[5][1] as { message: { conversation_id: string } };
    expect(messageVars.message.conversation_id).toBe('conv-1');
  });

  it('skips unsupported lifecycle types', async () => {
    process.env.PUSH_NOTIFICATIONS_ENABLED = 'true';

    await notifyEscrowLifecycleParticipants('conversation-1', 'milestone_completed');

    expect(requestMock).not.toHaveBeenCalled();
    expect(notifyUser).not.toHaveBeenCalled();
  });
});
