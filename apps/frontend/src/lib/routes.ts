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
  hotelDetails: (hotelId: string) =>
    withQuery('/dashboard/hotel/details', new URLSearchParams({ hotelId })),
  suggestions: (query?: URLSearchParams) =>
    withQuery('/suggestions', query),
  conversation: (id: string) => `/dashboard/messages/${id}`,
  login: (next?: string) =>
    next ? withQuery('/login', new URLSearchParams({ next })) : '/login',
};

export function safeNextPath(next: string | undefined): string {
  return next?.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
    ? next
    : '/dashboard';
}
