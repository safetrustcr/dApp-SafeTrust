import { describe, expect, it } from 'vitest';
import { routes, safeNextPath } from './routes';

describe('routes', () => {
  it('builds canonical public listing and booking paths', () => {
    expect(routes.listing({ kind: 'apartment', id: 'apartment-uuid' })).toBe(
      '/apartment/apartment-uuid',
    );
    expect(routes.bookHotel('hotel-uuid')).toBe('/hotel/hotel-uuid/escrow/create');
    expect(routes.hotelDetails('hotel-uuid')).toBe('/dashboard/hotel/details?hotelId=hotel-uuid');
  });

  it('serializes query parameters only when present', () => {
    expect(routes.rent()).toBe('/rent');
    expect(routes.rent(new URLSearchParams({ location: 'San José' }))).toBe(
      '/rent?location=San+Jos%C3%A9',
    );
    expect(routes.suggestions(new URLSearchParams({ selected: 'listing-uuid' }))).toBe(
      '/suggestions?selected=listing-uuid',
    );
  });

  it('allows only local post-login destinations', () => {
    expect(safeNextPath('/apartment/listing')).toBe('/apartment/listing');
    expect(safeNextPath('//example.com')).toBe('/dashboard');
    expect(safeNextPath(undefined)).toBe('/dashboard');
  });

  it.each([
    ['tab', '/\t/evil.example'],
    ['newline', '/\n/evil.example'],
    ['carriage return', '/\r/evil.example'],
    ['backslash', '/\\evil.example'],
    ['absolute URL', 'https://evil.example/'],
    ['scheme-relative', '//evil.example'],
  ])('refuses a %s that would leave the site', (_case, next) => {
    expect(safeNextPath(next)).toBe('/dashboard');
  });

  it('keeps local booking paths, with their query and hash', () => {
    expect(safeNextPath('/apartment/a-uuid/escrow/create?kind=x#pay')).toBe(
      '/apartment/a-uuid/escrow/create?kind=x#pay',
    );
    expect(safeNextPath('/suggestions?selected=b')).toBe('/suggestions?selected=b');
  });
});
