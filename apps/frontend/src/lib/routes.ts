export type ListingRoute = { kind: 'apartment' | 'hotel'; id: string };

function withQuery(path: string, query?: URLSearchParams): string {
  const serialized = query?.toString();
  return serialized ? `${path}?${serialized}` : path;
}

export const routes = {
  home: () => '/',
  rent: (query?: URLSearchParams) => withQuery('/rent', query),
  listing: (listing: ListingRoute) => `/${listing.kind}/${listing.id}`,
  bookApartment: (id: string) => `/apartment/${id}/escrow/create`,
  /** Hotel escrow is keyed by a reservation id, never a hotel id. */
  bookHotel: (reservationId: string) => `/hotel/${reservationId}/escrow/create`,
  /** Where a guest picks a room and dates; payment then creates the reservation. */
  hotelDetails: (hotelId: string, query?: URLSearchParams) =>
    withQuery(`/hotel/${encodeURIComponent(hotelId)}`, query),
  /** Reviews the chosen room and dates, then creates the reservation. */
  hotelCheckout: (hotelId: string, query?: URLSearchParams) =>
    withQuery(`/hotel/${encodeURIComponent(hotelId)}/book`, query),
  hotelEscrow: (reservationId: string) =>
    `/escrow/${encodeURIComponent(reservationId)}/escrow/create?kind=hotel-room`,
  suggestions: (query?: URLSearchParams) =>
    withQuery('/suggestions', query),
  conversation: (id: string) => `/dashboard/messages/${id}`,
  login: (next?: string) =>
    next ? withQuery('/login', new URLSearchParams({ next })) : '/login',
};

const DEFAULT_NEXT = '/dashboard';
// Any origin works: we only compare it with what the parsed path resolves to.
const PROBE_ORIGIN = 'http://safetrust.invalid';
// URL parsing drops tab, newline and carriage return, so "/\t/evil.example"
// would become "//evil.example": refuse control characters outright.
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/;

/**
 * A same-site path to continue to after sign-in, or /dashboard. The value is
 * parsed the way a browser resolves it, and kept only if that stays on this
 * origin; the normalized path is returned, never the raw input.
 */
export function safeNextPath(next: string | undefined): string {
  if (!next?.startsWith('/') || CONTROL_CHARACTERS.test(next)) return DEFAULT_NEXT;
  try {
    const url = new URL(next, PROBE_ORIGIN);
    if (url.origin !== PROBE_ORIGIN) return DEFAULT_NEXT;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_NEXT;
  }
}
