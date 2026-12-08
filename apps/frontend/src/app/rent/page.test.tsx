// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';

const { push, search } = vi.hoisted(() => ({
  push: vi.fn(),
  search: { current: '' },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.current),
  usePathname: () => '/rent',
}));
vi.mock('next/link', () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    <a href={href} {...props} />,
}));
vi.mock('@/components/ui/image', () => ({
  Image: () => <span />,
}));
// The header reads the Firebase/Pollar session; render it signed out.
vi.mock('@/lib/session/use-session-view', () => ({
  useSessionView: () => ({
    status: 'unauthenticated',
    displayName: null,
    avatarUrl: null,
    roles: [],
    activeRole: null,
    walletAddress: null,
  }),
}));
vi.mock('@/components/layouts/SearchHeader', () => ({
  SearchHeader: () => null,
}));
vi.mock('@/hooks/use-rental-properties', () => ({
  useRentalProperties: () => ({
    properties: [
      {
        id: '8f8043b4-b9c2-4da6-9b4e-225ab7a020f3',
        kind: 'apartment',
        name: 'Saved apartment',
        address: 'Calle 1',
        city: 'San José',
        price: 1200,
        images: [],
        description: null,
      },
      {
        id: 'd2e5f8b8-394b-4012-b1d8-58a08701f200',
        kind: 'hotel',
        name: 'Saved hotel',
        address: 'Main street',
        city: 'Heredia',
        price: 80,
        images: [],
        description: null,
        rooms: [],
      },
    ],
    loading: false,
    error: '',
    hasMore: false,
    refetch: vi.fn(),
    loadMore: vi.fn(),
  }),
}));

import RentPage from './page';

beforeAll(() => {
  // motion's useInView and useReducedMotion need these browser APIs.
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal('IntersectionObserver', NoopObserver);
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList,
  );
});

afterEach(() => {
  cleanup();
  push.mockClear();
  search.current = '';
});

const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

describe('public rent browsing', () => {
  it('renders canonical listing hrefs containing the real UUID', () => {
    render(<RentPage />);
    expect(href('View Saved apartment')).toBe('/apartment/8f8043b4-b9c2-4da6-9b4e-225ab7a020f3');
    expect(href('View Saved hotel')).toBe('/hotel/d2e5f8b8-394b-4012-b1d8-58a08701f200');
  });

  it('books apartments through escrow and hotels through room selection', () => {
    render(<RentPage />);
    expect(href('Book Saved apartment')).toBe(
      '/apartment/8f8043b4-b9c2-4da6-9b4e-225ab7a020f3/escrow/create',
    );
    expect(href('Book Saved hotel')).toBe(
      '/dashboard/hotel/details?hotelId=d2e5f8b8-394b-4012-b1d8-58a08701f200',
    );
  });

  it('shows the rate with its period', () => {
    render(<RentPage />);
    expect(screen.getByText('$1,200')).toBeTruthy();
    expect(screen.getByText('/ month')).toBeTruthy();
    expect(screen.getByText('/ night')).toBeTruthy();
  });

  it('stores supported filter changes in the URL', () => {
    render(<RentPage />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hotels' }));
    expect(push).toHaveBeenCalledWith('/rent?kind=hotel', { scroll: false });
  });

  it('adds a second stay type instead of replacing the first', () => {
    search.current = 'kind=hotel&ref=home';
    render(<RentPage />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Apartments' }));
    expect(push).toHaveBeenCalledWith('/rent?ref=home&kind=apartment%2Chotel', {
      scroll: false,
    });
  });

  it('applies the filters in the URL', () => {
    search.current = 'kind=hotel';
    render(<RentPage />);
    expect(screen.queryByRole('link', { name: 'View Saved apartment' })).toBeNull();
    expect(screen.getByRole('link', { name: 'View Saved hotel' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /1 place in all locations/ })).toBeTruthy();
  });

  it('filters by a destination from the strip', () => {
    render(<RentPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Heredia, 1 stay' }));
    expect(push).toHaveBeenCalledWith('/rent?locations=Heredia', { scroll: false });
  });

  it('searches by location', () => {
    render(<RentPage />);
    fireEvent.change(screen.getByLabelText('Search by location'), {
      target: { value: ' Sabana ' },
    });
    fireEvent.submit(screen.getByRole('search'));
    expect(push).toHaveBeenCalledWith('/rent?location=Sabana', { scroll: false });
  });

  it('offers to clear filters when nothing matches', () => {
    search.current = 'location=Lim%C3%B3n';
    render(<RentPage />);
    expect(screen.getByRole('heading', { name: 'No stays match these filters' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    expect(push).toHaveBeenCalledWith('/rent', { scroll: false });
  });
});
