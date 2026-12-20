/** Every hotel on the platform is in Costa Rica: UTC-6, with no daylight saving. */
const HOTEL_TIME_ZONE = 'America/Costa_Rica';

/** Midnight UTC to noon in Costa Rica, the usual check-out time. */
const CHECK_OUT_OFFSET_MS = 18 * 3_600_000;
const DAY_MS = 24 * 3_600_000;

/** Today's calendar day at the hotel, as YYYY-MM-DD. */
export function hotelToday(now = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: HOTEL_TIME_ZONE }).format(now);
}

/**
 * When a stay is over. Bookings store check-out as a calendar day at midnight
 * UTC, which is 6 PM the evening before at the hotel, so a day counts as
 * finished at noon there. A value with a time of day is already an instant.
 */
export function hotelStayEnd(checkOut: string): Date {
  const end = new Date(checkOut);
  return end.getTime() % DAY_MS === 0 ? new Date(end.getTime() + CHECK_OUT_OFFSET_MS) : end;
}
