import { afterEach, describe, expect, it } from 'vitest';

import { bootTestClient } from '../helpers/boot.js';
import { restoreEnv } from '../helpers/env.js';
import { graphqlDocuments, jsonResponse, stubFetch, type RecordedCall } from '../helpers/fetch.js';
import { jsonOf, textOf, type TestClient } from '../helpers/mcp.js';

const HOTEL_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RESERVATION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const GUEST_WALLET = `G${'C'.repeat(55)}`;

const HOTEL_ROW = { id: HOTEL_ID, name: 'Casa Verde' };

const RESERVATION_ROW = {
  id: RESERVATION_ID,
  wallet_address: GUEST_WALLET,
  reservation_status: 'PENDING',
  check_in: '2026-03-01',
  check_out: '2026-03-05',
  total_amount: '450.00',
  room: { room_number: '12A', hotel: { name: 'Casa Verde' } },
};

let open: TestClient | undefined;

async function boot(): Promise<TestClient> {
  open = await bootTestClient();
  return open;
}

/** Answers reservations_by_pk and escrows separately, in call order. */
function stubReservationAndEscrow(reservation: unknown, escrows: unknown[] = []) {
  return stubFetch((call: RecordedCall) => {
    const query = JSON.parse(call.body ?? '{}').query as string;
    return jsonResponse({
      data: query.includes('reservations_by_pk')
        ? { reservations_by_pk: reservation }
        : { escrows },
    });
  });
}

afterEach(async () => {
  await open?.close();
  open = undefined;
  restoreEnv();
});

describe('list-hotels', () => {
  it('turns a name search into a bound variable and caps the rows', async () => {
    const { calls } = stubFetch(() => jsonResponse({ data: { hotels: [HOTEL_ROW] } }));
    const { client } = await boot();

    const result = await client.callTool({
      name: 'list-hotels',
      arguments: { search: 'verde', limit: 5 },
    });

    const [query] = graphqlDocuments(calls);
    expect(query).toContain('$search: String!');
    expect(query).toContain('name: { _ilike: $search }');
    expect(query).toContain('limit: 5');
    expect(JSON.parse(calls[0].body ?? '{}').variables).toEqual({ search: '%verde%' });

    expect(textOf(result)).toContain('1 hotel(s) found.');
    expect(jsonOf(result)).toEqual([HOTEL_ROW]);
  });

  it('escapes ILIKE metacharacters so they match literally', async () => {
    const { calls } = stubFetch(() => jsonResponse({ data: { hotels: [] } }));
    const { client } = await boot();

    await client.callTool({ name: 'list-hotels', arguments: { search: '50%_off\\' } });

    expect(JSON.parse(calls[0].body ?? '{}').variables).toEqual({ search: '%50\\%\\_off\\\\%' });
  });

  it('reports a filter miss without falling back to fixtures', async () => {
    stubFetch(() => jsonResponse({ data: { hotels: [] } }));
    const { client } = await boot();

    const result = await client.callTool({ name: 'list-hotels', arguments: {} });

    expect(textOf(result)).toBe('No hotels matched those filters.');
  });

  it('reports a Hasura failure as a tool error', async () => {
    stubFetch(() => {
      throw new TypeError('connect ECONNREFUSED');
    });
    const { client } = await boot();

    const result = await client.callTool({ name: 'list-hotels', arguments: {} });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe('Cannot reach local Hasura. Is infra/backend/bin/start running?');
  });
});

describe('list-reservations', () => {
  it('filters by hotel, status and payableOnly, newest check-in first', async () => {
    const { calls } = stubFetch(() => jsonResponse({ data: { reservations: [RESERVATION_ROW] } }));
    const { client } = await boot();

    const result = await client.callTool({
      name: 'list-reservations',
      arguments: { hotelId: HOTEL_ID, status: 'CONFIRMED', payableOnly: true, limit: 20 },
    });

    const [query] = graphqlDocuments(calls);
    expect(query).toContain('$hotelId: uuid');
    expect(query).toContain('$status: String');
    expect(query).toContain('$payableOnly: [String!]');
    expect(query).toContain('order_by: { check_in: desc }');
    expect(query).toContain('limit: 20');
    expect(JSON.parse(calls[0].body ?? '{}').variables).toEqual({
      hotelId: HOTEL_ID,
      status: 'CONFIRMED',
      payableOnly: ['PENDING', 'CONFIRMED'],
    });

    // The list never asks for, or renders, the guest wallet.
    expect(query).not.toContain('wallet_address');
    expect(jsonOf(result)).toEqual([
      {
        id: RESERVATION_ID,
        reservation_status: 'PENDING',
        check_in: '2026-03-01',
        check_out: '2026-03-05',
        total_amount: '450.00',
        room_number: '12A',
        hotel: 'Casa Verde',
      },
    ]);
  });

  it('reports a filter miss', async () => {
    stubFetch(() => jsonResponse({ data: { reservations: [] } }));
    const { client } = await boot();

    const result = await client.callTool({ name: 'list-reservations', arguments: {} });

    expect(textOf(result)).toBe('No reservations matched those filters.');
  });
});

describe('get-reservation', () => {
  it('returns the reservation with a shortened guest wallet and the escrow status', async () => {
    stubReservationAndEscrow(RESERVATION_ROW, [
      { engagement_id: `hotel:${RESERVATION_ID}`, status: 'FUNDED' },
    ]);
    const { client } = await boot();

    const result = await client.callTool({
      name: 'get-reservation',
      arguments: { reservationId: RESERVATION_ID },
    });

    const text = textOf(result);
    expect(text).toContain('Hotel reservation: Casa Verde · Room 12A');
    expect(text).toContain('status: PENDING');
    expect(text).toContain('total_amount: 450.00 USDC (the escrow amount)');
    expect(text).toContain('guest wallet: GCCC…CCCC');
    expect(text).toContain(`escrow: FUNDED (engagementId hotel:${RESERVATION_ID})`);
    expect(text).not.toContain(GUEST_WALLET);
  });

  it('never renders guest identity the query did not ask for', async () => {
    const { calls } = stubReservationAndEscrow({
      ...RESERVATION_ROW,
      firebase_uid: 'firebase-uid-123',
      guest: { email: 'guest@example.com' },
    });
    const { client } = await boot();

    const result = await client.callTool({
      name: 'get-reservation',
      arguments: { reservationId: RESERVATION_ID },
    });

    const [query] = graphqlDocuments(calls);
    expect(query).not.toContain('firebase_uid');
    expect(query).not.toContain('guest {');

    const text = textOf(result);
    expect(text).not.toContain('firebase-uid-123');
    expect(text).not.toContain('guest@example.com');
  });

  it('warns when the reservation has no guest wallet or escrow', async () => {
    stubReservationAndEscrow({ ...RESERVATION_ROW, wallet_address: null });
    const { client } = await boot();

    const result = await client.callTool({
      name: 'get-reservation',
      arguments: { reservationId: RESERVATION_ID },
    });

    const text = textOf(result);
    expect(text).toContain('guest has no Stellar wallet on the reservation');
    expect(text).toContain('escrow: none yet');
  });

  it('reports an unknown reservation', async () => {
    stubReservationAndEscrow(null);
    const { client } = await boot();

    const result = await client.callTool({
      name: 'get-reservation',
      arguments: { reservationId: RESERVATION_ID },
    });

    expect(textOf(result)).toBe(`No hotel reservation found with id ${RESERVATION_ID}.`);
  });

  it('rejects a non-UUID id before touching Hasura', async () => {
    const { fetchMock } = stubFetch();
    const { client } = await boot();

    const result = await client.callTool({
      name: 'get-reservation',
      arguments: { reservationId: 'not-a-uuid' },
    });

    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
