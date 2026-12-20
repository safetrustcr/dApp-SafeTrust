// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';

const { push, replace, search } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  search: { current: '' },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(search.current),
  usePathname: () => '/suggestions',
}));
vi.mock('next/link', () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    <a href={href} {...props} />,
}));
vi.mock('@/components/ui/image', () => ({
  Image: () => <span />,
}));
const auth = vi.hoisted(() => ({
  current: { user: null as { uid: string } | null, loading: false },
}));
vi.mock('@/components/auth/hooks/auth.hook', () => ({
  useAuthUser: () => auth.current,
}));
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
vi.mock('@/hooks/use-listings', () => ({
  useListings: () => ({
    properties: [
      {
        id: 'first-uuid',
        kind: 'apartment',
        name: 'Centro loft',
        address: 'Avenida Central',
        city: 'San José',
        price: 1200,
        images: [],
        description: 'Close to everything.',
      },
      {
        id: 'second-uuid',
        kind: 'apartment',
        name: 'Sabana suite',
        address: 'Calle 42',
        city: 'San José',
        price: 950,
        images: [],
        description: null,
      },
    ],
    loading: false,
    error: '',
    refetch: vi.fn(),
  }),
}));

import SuggestionsPage from './page';

beforeAll(() => {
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
  replace.mockClear();
  search.current = '';
  auth.current = { user: null, loading: false };
});

describe('suggestions page', () => {
  it('renders outside the dashboard, with no dashboard sidebar', () => {
    render(<SuggestionsPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Stays picked for you' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Escrow Dashboard/ })).toBeNull();
  });

  it('selects the first stay by default and records it in the URL', () => {
    render(<SuggestionsPage />);
    expect(screen.getByRole('heading', { level: 2, name: 'Centro loft' })).toBeTruthy();
    expect(replace).toHaveBeenCalledWith('/suggestions?selected=first-uuid', { scroll: false });
  });

  it('shows the stay chosen in the list', () => {
    search.current = 'selected=first-uuid';
    render(<SuggestionsPage />);
    fireEvent.click(screen.getByRole('button', { name: /Sabana suite/ }));
    expect(push).toHaveBeenCalledWith('/suggestions?selected=second-uuid', { scroll: false });
  });

  it('sends signed-out guests to log in before booking', () => {
    search.current = 'selected=second-uuid';
    render(<SuggestionsPage />);
    expect(screen.getByRole('heading', { level: 2, name: 'Sabana suite' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Book Sabana suite' }).getAttribute('href')).toBe(
      '/login?next=%2Fapartment%2Fsecond-uuid%2Fescrow%2Fcreate',
    );
  });

  it('keeps Book disabled until the session is known', () => {
    auth.current = { user: null, loading: true };
    search.current = 'selected=first-uuid';
    render(<SuggestionsPage />);
    const book = screen.getByRole('button', { name: 'Book Centro loft' });
    expect((book as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('link', { name: 'Book Centro loft' })).toBeNull();
  });

  it('sends signed-in guests straight to booking', () => {
    auth.current = { user: { uid: 'guest' }, loading: false };
    search.current = 'selected=first-uuid';
    render(<SuggestionsPage />);
    expect(screen.getByRole('link', { name: 'Book Centro loft' }).getAttribute('href')).toBe(
      '/apartment/first-uuid/escrow/create',
    );
  });
});
