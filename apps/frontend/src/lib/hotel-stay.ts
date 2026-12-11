/** The longest stay apps/api accepts (create-reservation.handler). */
export const MAX_NIGHTS = 30;

/** Whole nights between two YYYY-MM-DD dates; 0 unless check-out is later. */
export function nightsBetween(checkIn: string, checkOut: string): number {
  const start = new Date(checkIn).getTime();
  const end = new Date(checkOut).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.ceil((end - start) / 86_400_000);
}

/** Why these dates can't be booked, or null (also while one is missing). */
export function stayError(checkIn: string, checkOut: string): string | null {
  if (!checkIn || !checkOut) return null;
  const nights = nightsBetween(checkIn, checkOut);
  if (nights === 0) return "Check-out must be after check-in.";
  if (nights > MAX_NIGHTS) return `Stays are limited to ${MAX_NIGHTS} nights.`;
  return null;
}

/** Today in the visitor's time zone, as YYYY-MM-DD for date inputs. */
export function todayInputValue(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;
