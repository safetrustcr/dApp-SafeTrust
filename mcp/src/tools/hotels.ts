import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { auditToolCall } from '../lib/audit.js';
import { PAYABLE_RESERVATION } from '../lib/booking.js';
import { getEscrow } from '../lib/escrow-data.js';
import { buildWhere, hasuraRequest } from '../lib/hasura.js';
import { redactWallet } from '../lib/redact.js';
import { describeError, errorResult, jsonBlock, textResult } from '../lib/response.js';

type Hotel = { id: string; name: string };

type Reservation = {
  id: string;
  wallet_address: string | null;
  reservation_status: string;
  check_in: string | null;
  check_out: string | null;
  total_amount: string | number | null;
  room: { room_number: string; hotel: { name: string } } | null;
};

/** Escapes ILIKE metacharacters so a search matches them literally. */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Columns available to the mcp_reader role. */
const HOTEL_FIELDS = `
  id
  name
`;

const RESERVATION_FIELDS = `
  id
  reservation_status
  check_in
  check_out
  total_amount
  room {
    room_number
    hotel { name }
  }
`;

export function registerHotelTools(server: McpServer) {
  server.registerTool(
    'list-hotels',
    {
      title: 'List hotels',
      description:
        'List SafeTrust hotels with an optional case-insensitive name search. Use the id with ' +
        'list-reservations to find a bookable reservation.',
      inputSchema: {
        search: z.string().optional().describe('Case-insensitive substring match on the name'),
        limit: z.number().int().min(1).max(100).optional().describe('Row limit (default 10)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ search, limit }) => {
      auditToolCall('list-hotels');
      const resultLimit = limit ?? 10;
      const where = buildWhere([
        [
          'search',
          'String!',
          '{ name: { _ilike: $search } }',
          search ? `%${escapeLikePattern(search)}%` : undefined,
        ],
      ]);

      const query = `
        query ListHotels${where.variableDefinitions} {
          hotels(
            ${where.whereArgument}
            order_by: { created_at: desc }
            limit: ${resultLimit}
          ) {
            ${HOTEL_FIELDS}
          }
        }
      `;

      try {
        const data = await hasuraRequest<{ hotels: Hotel[] }>(query, where.variables);

        if (data.hotels.length === 0) {
          return textResult('No hotels matched those filters.');
        }

        return textResult(
          `${data.hotels.length} hotel(s) found.${
            data.hotels.length >= resultLimit ? ` Result limit ${resultLimit} reached.` : ''
          }`,
          jsonBlock(data.hotels),
        );
      } catch (error) {
        return errorResult(describeError(error));
      }
    },
  );

  server.registerTool(
    'list-reservations',
    {
      title: 'List reservations',
      description:
        'List hotel reservations with their room, hotel, stay dates and amount, newest check-in first. ' +
        'payableOnly keeps the statuses deploy-escrow accepts. Use the id with get-booking-context, ' +
        'get-reservation or deploy-escrow.',
      inputSchema: {
        hotelId: z.string().uuid().optional().describe('Only reservations at this hotel'),
        status: z.string().optional().describe('Exact reservation_status, e.g. PENDING or CONFIRMED'),
        payableOnly: z
          .boolean()
          .optional()
          .describe('Only PENDING or CONFIRMED, the statuses deploy-escrow can pay. Defaults to false.'),
        limit: z.number().int().min(1).max(100).optional().describe('Row limit (default 10)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ hotelId, status, payableOnly, limit }) => {
      auditToolCall('list-reservations');
      const resultLimit = limit ?? 10;
      const where = buildWhere([
        ['hotelId', 'uuid', '{ room: { hotel_id: { _eq: $hotelId } } }', hotelId],
        ['status', 'String', '{ reservation_status: { _eq: $status } }', status],
        [
          'payableOnly',
          '[String!]',
          '{ reservation_status: { _in: $payableOnly } }',
          payableOnly ? PAYABLE_RESERVATION : undefined,
        ],
      ]);

      const query = `
        query ListReservations${where.variableDefinitions} {
          reservations(
            ${where.whereArgument}
            order_by: { check_in: desc }
            limit: ${resultLimit}
          ) {
            ${RESERVATION_FIELDS}
          }
        }
      `;

      try {
        const data = await hasuraRequest<{ reservations: Reservation[] }>(query, where.variables);

        if (data.reservations.length === 0) {
          return textResult('No reservations matched those filters.');
        }

        const rows = data.reservations.map((reservation) => ({
          id: reservation.id,
          reservation_status: reservation.reservation_status,
          check_in: reservation.check_in,
          check_out: reservation.check_out,
          total_amount: reservation.total_amount,
          room_number: reservation.room?.room_number ?? null,
          hotel: reservation.room?.hotel.name ?? null,
        }));

        return textResult(
          `${rows.length} reservation(s) found.${
            rows.length >= resultLimit ? ` Result limit ${resultLimit} reached.` : ''
          }`,
          jsonBlock(rows),
        );
      } catch (error) {
        return errorResult(describeError(error));
      }
    },
  );

  server.registerTool(
    'get-reservation',
    {
      title: 'Get reservation',
      description:
        'Get one hotel reservation with its room, hotel, stay, amount, the guest wallet (shortened) and ' +
        'the escrow status if one exists. Use the reservationId with get-booking-context or deploy-escrow.',
      inputSchema: {
        reservationId: z.string().uuid().describe('UUID of the reservation'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ reservationId }) => {
      auditToolCall('get-reservation');
      try {
        const data = await hasuraRequest<{ reservations_by_pk: Reservation | null }>(
          `query GetReservation($id: uuid!) {
             reservations_by_pk(id: $id) {
               wallet_address
               ${RESERVATION_FIELDS}
             }
           }`,
          { id: reservationId },
        );

        const reservation = data.reservations_by_pk;
        if (!reservation) {
          return textResult(`No hotel reservation found with id ${reservationId}.`);
        }

        const room = reservation.room;
        const wallet = redactWallet(reservation.wallet_address);
        const escrow = await getEscrow({ engagementId: `hotel:${reservation.id}` });

        return textResult(
          `Hotel reservation: ${room ? `${room.hotel.name} · Room ${room.room_number}` : '(no room)'}`,
          `id: ${reservation.id}`,
          `status: ${reservation.reservation_status}`,
          `check_in: ${reservation.check_in ?? 'unknown'} → check_out: ${reservation.check_out ?? 'unknown'}`,
          `total_amount: ${reservation.total_amount ?? 'unknown'} USDC (the escrow amount)`,
          wallet
            ? `guest wallet: ${wallet}`
            : 'guest has no Stellar wallet on the reservation — deploy-escrow will be blocked',
          escrow
            ? `escrow: ${escrow.status} (engagementId ${escrow.engagement_id})`
            : 'escrow: none yet',
          '',
          'Next: get-booking-context with this reservationId, then deploy-escrow.',
        );
      } catch (error) {
        return errorResult(describeError(error));
      }
    },
  );
}
