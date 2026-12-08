'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { Header } from '@/components/layouts/Header';
import { FilterSidebar } from '@/components/rent/FilterSidebar';
import { ListingCard } from '@/components/rent/ListingCard';
import { LocationStrip } from '@/components/rent/LocationStrip';
import { RentFiltersDrawer } from '@/components/rent/RentFiltersDrawer';
import { RentMotion, RentReveal } from '@/components/rent/RentMotion';
import { SortMenu } from '@/components/rent/SortMenu';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useRentalProperties } from '@/hooks/use-rental-properties';
import { propertyToListing } from '@/lib/rent/property-listing';
import {
  activeFilterCount,
  applyRentFilters,
  describeLocations,
  parseRentFilters,
  rentFacets,
  rentFiltersToQuery,
  type RentFilters,
} from '@/lib/rent/rent-filters';
import { routes } from '@/lib/routes';

function RentListingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { properties, loading, error, hasMore, loadMore, refetch } =
    useRentalProperties('both');

  const filters = useMemo(
    () => parseRentFilters(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const [search, setSearch] = useState(filters.location);
  useEffect(() => setSearch(filters.location), [filters.location]);

  const listings = useMemo(() => properties.map(propertyToListing), [properties]);
  const results = useMemo(() => applyRentFilters(listings, filters), [listings, filters]);
  const facets = useMemo(() => rentFacets(listings, filters), [listings, filters]);
  const propertyByKey = useMemo(
    () => new Map(properties.map((property) => [`${property.kind}:${property.id}`, property])),
    [properties],
  );

  const update = (patch: Partial<RentFilters>) =>
    router.push(
      routes.rent(
        rentFiltersToQuery(
          { ...filters, ...patch },
          new URLSearchParams(searchParams.toString()),
        ),
      ),
      { scroll: false },
    );
  // Every reset path bumps the key, dropping a price change still pending in
  // either sidebar's slider.
  const [resetKey, setResetKey] = useState(0);
  const reset = () => {
    setResetKey((key) => key + 1);
    router.push(routes.rent(), { scroll: false });
  };
  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update({ location: search.trim() });
  };

  const activeCount = activeFilterCount(filters);
  const ready = !loading && !error;
  const sidebar = { filters, facets, onChange: update, onReset: reset, resetKey };

  return (
    <RentMotion>
      <Header />
      <main className="min-h-screen bg-background text-foreground">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <RentReveal className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                Browse stays
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                Find a place to stay
              </h1>
              <p className="mt-2 text-muted-foreground">
                Apartments and hotels with your deposit held in escrow.
              </p>
            </div>
            <Link
              href={routes.suggestions()}
              className="text-sm font-semibold text-orange-700 hover:underline dark:text-orange-300"
            >
              Suggestions view
            </Link>
          </RentReveal>

          <form role="search" onSubmit={submitSearch} className="mt-6 flex max-w-xl gap-2">
            <label htmlFor="rent-location" className="sr-only">
              Search by location
            </label>
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="rent-location"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="City, neighborhood or address"
                className="min-h-11 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <button
              type="submit"
              className="min-h-11 shrink-0 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Search
            </button>
          </form>

          {ready && (
            <div className="mt-8">
              <LocationStrip
                locations={facets.locations}
                selected={filters.locations}
                onSelect={(location) =>
                  update({
                    locations:
                      location === null
                        ? []
                        : filters.locations.includes(location)
                          ? filters.locations.filter((value) => value !== location)
                          : [...filters.locations, location],
                  })
                }
              />
            </div>
          )}

          <div className="mt-8 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <aside
              aria-label="Filters"
              className="hidden h-fit border-border lg:block lg:border-r lg:pr-6"
            >
              <FilterSidebar {...sidebar} />
            </aside>

            <section aria-labelledby="rent-results" className="min-w-0">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h2 id="rent-results" aria-live="polite" className="text-sm text-muted-foreground">
                  {ready ? (
                    <>
                      <span className="font-semibold text-foreground">
                        {results.length} {results.length === 1 ? 'place' : 'places'}
                      </span>{' '}
                      in {describeLocations(filters.locations)}
                      {filters.location && <> matching “{filters.location}”</>}
                    </>
                  ) : (
                    'Stays'
                  )}
                </h2>
                <div className="flex items-center gap-2">
                  <RentFiltersDrawer
                    {...sidebar}
                    activeCount={activeCount}
                    resultCount={results.length}
                  />
                  <SortMenu value={filters.sort} onChange={(sort) => update({ sort })} />
                </div>
              </div>

              {loading && (
                <div
                  role="status"
                  aria-label="Loading stays"
                  className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3"
                >
                  {Array.from({ length: 6 }, (_, index) => (
                    <div key={index} className="overflow-hidden rounded-[16px] border border-border">
                      <Skeleton className="aspect-[16/10] rounded-none" />
                      <div className="space-y-3 p-4">
                        <Skeleton className="h-5 w-1/3" />
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-10 w-full" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <div role="alert" className="rounded-[16px] border border-destructive/30 p-8 text-center">
                  <p>We couldn&apos;t load stays.</p>
                  <button
                    type="button"
                    onClick={refetch}
                    className="mt-3 font-semibold text-orange-700 underline dark:text-orange-300"
                  >
                    Try again
                  </button>
                </div>
              )}

              {ready && results.length === 0 && (
                <EmptyState
                  title={listings.length ? 'No stays match these filters' : 'No stays listed yet'}
                  description={
                    listings.length
                      ? 'Try another location or widen the price range.'
                      : 'New apartments and hotels appear here as hosts list them.'
                  }
                  action={
                    listings.length ? (
                      <button
                        type="button"
                        onClick={reset}
                        className="font-semibold text-orange-700 underline dark:text-orange-300"
                      >
                        Clear search and filters
                      </button>
                    ) : undefined
                  }
                />
              )}

              {ready && results.length > 0 && (
                <>
                  <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {results.map((listing, index) => {
                      const property = propertyByKey.get(`${listing.kind}:${listing.id}`);
                      return property ? (
                        <li key={`${property.kind}:${property.id}`} className="min-w-0">
                          <RentReveal delay={Math.min(index, 5) * 0.04} className="h-full">
                            <ListingCard property={property} location={listing.location} />
                          </RentReveal>
                        </li>
                      ) : null;
                    })}
                  </ul>
                  {hasMore && (
                    <div className="mt-8 flex justify-center">
                      <button
                        type="button"
                        onClick={loadMore}
                        className="min-h-11 rounded-md border border-border px-5 font-semibold hover:bg-muted"
                      >
                        Load more stays
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      </main>
    </RentMotion>
  );
}

export default function RentPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-background" />}>
      <RentListingPage />
    </Suspense>
  );
}
