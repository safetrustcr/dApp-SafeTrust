import { describe, expect, it } from 'vitest';
import { hotelStayEnd, hotelToday } from '../hotel-time.js';

describe('hotel time', () => {
  it('ends a stay at noon in Costa Rica on the check-out day', () => {
    expect(hotelStayEnd('2026-08-03T00:00:00+00:00').toISOString()).toBe('2026-08-03T18:00:00.000Z');
    expect(hotelStayEnd('2026-08-03').toISOString()).toBe('2026-08-03T18:00:00.000Z');
  });

  it('keeps a check-out that has a time of day', () => {
    expect(hotelStayEnd('2026-08-03T16:30:00Z').toISOString()).toBe('2026-08-03T16:30:00.000Z');
  });

  it('uses the calendar day at the hotel', () => {
    expect(hotelToday(new Date('2026-08-03T05:59:00Z'))).toBe('2026-08-02');
    expect(hotelToday(new Date('2026-08-03T06:00:00Z'))).toBe('2026-08-03');
  });
});
