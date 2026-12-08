'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo } from 'react';
import type { PublicRentalProperty } from '@safetrust/types';
import { useAuthUser } from '@/components/auth/hooks/auth.hook';
import { Header } from '@/components/layouts/Header';
import { formatPrice } from '@/components/rent/format-price';
import { RentMotion, RentReveal } from '@/components/rent/RentMotion';
import { EmptyState } from '@/components/ui/empty-state';
import { Image } from '@/components/ui/image';
import { Skeleton } from '@/components/ui/skeleton';
import { useListings } from '@/hooks/use-listings';
import { routes } from '@/lib/routes';

const BOOK_CLASS =
  'inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const placeOf = (property: PublicRentalProperty) =>
  [property.address, property.city].filter(Boolean).join(', ') || 'Location not provided';

function Price({ property, large = false }: { property: PublicRentalProperty; large?: boolean }) {
  if (property.price === null) {
    return <span className="font-semibold text-muted-foreground">Rate unavailable</span>;
  }
  return (
    <span className="flex flex-wrap items-baseline gap-x-1">
      <span className={`${large ? 'text-3xl' : 'text-base'} font-semibold text-foreground`}>
        {formatPrice(property.price)}
      </span>
      <span className="text-sm text-muted-foreground">/ month</span>
    </span>
  );
}

function SuggestionsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { properties, loading, error, refetch } = useListings({ limit: 24, kind: 'apartment' });
  const { user, loading: authLoading } = useAuthUser();
  const selectedId = searchParams.get('selected');
  const selected = useMemo(
    () => properties.find((property) => property.id === selectedId) ?? properties[0],
    [properties, selectedId],
  );

  useEffect(() => {
    if (loading || error || !selected || selected.id === selectedId) return;
    const query = new URLSearchParams(searchParams.toString());
    query.set('selected', selected.id);
    router.replace(routes.suggestions(query), { scroll: false });
  }, [error, loading, router, searchParams, selected, selectedId]);

  const selectListing = (id: string) => {
    const query = new URLSearchParams(searchParams.toString());
    query.set('selected', id);
    router.push(routes.suggestions(query), { scroll: false });
  };

  const ready = !loading && !error;
  // Until Firebase restores the session we can't tell where Book should go.
  const bookHref =
    selected && !authLoading
      ? user
        ? routes.bookApartment(selected.id)
        : routes.login(routes.bookApartment(selected.id))
      : null;

  return (
    <RentMotion>
      <Header />
      <main className="min-h-screen bg-background text-foreground">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <RentReveal className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                Suggestions
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                Stays picked for you
              </h1>
              <p className="mt-2 text-muted-foreground">
                Explore available apartments selected from current listings.
              </p>
            </div>
            <Link
              href={routes.rent()}
              className="text-sm font-semibold text-orange-700 hover:underline dark:text-orange-300"
            >
              Browse all stays
            </Link>
          </RentReveal>

          {loading && (
            <div
              role="status"
              aria-label="Loading suggestions"
              className="mt-8 grid gap-8 lg:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]"
            >
              <div className="space-y-3">
                {Array.from({ length: 4 }, (_, index) => (
                  <Skeleton key={index} className="h-24 rounded-[16px]" />
                ))}
              </div>
              <Skeleton className="hidden aspect-[16/10] rounded-[16px] lg:block" />
            </div>
          )}

          {error && (
            <div role="alert" className="mt-8 rounded-[16px] border border-destructive/30 p-8 text-center">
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

          {ready && properties.length === 0 && (
            <div className="mt-8">
              <EmptyState
                title="No stays are available right now"
                description="New apartments appear here as hosts list them."
              />
            </div>
          )}

          {ready && selected && (
            <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]">
              <section aria-label="Suggested stays" className="min-w-0">
                <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
                  <span className="font-semibold text-foreground">
                    {properties.length} {properties.length === 1 ? 'apartment' : 'apartments'}
                  </span>{' '}
                  available
                </p>
                <ul className="space-y-3">
                  {properties.map((property, index) => {
                    const active = selected.id === property.id;
                    return (
                      <li key={property.id}>
                        <RentReveal delay={Math.min(index, 5) * 0.04}>
                          <button
                            type="button"
                            aria-pressed={active}
                            onClick={() => selectListing(property.id)}
                            className={`flex w-full min-w-0 items-center gap-4 rounded-[16px] border p-3 text-left transition-shadow hover:shadow-[0_12px_30px_rgba(0,0,0,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              active
                                ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30'
                                : 'border-border bg-card'
                            }`}
                          >
                            <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-[12px] bg-muted">
                              {property.images[0] ? (
                                <Image src={property.images[0]} alt="" fill sizes="96px" className="object-cover" />
                              ) : null}
                            </div>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold">{property.name}</span>
                              <span className="mt-1 block truncate text-xs text-muted-foreground">
                                {placeOf(property)}
                              </span>
                              <span className="mt-2 block">
                                <Price property={property} />
                              </span>
                            </span>
                          </button>
                        </RentReveal>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <RentReveal className="min-w-0">
                <article className="overflow-hidden rounded-[16px] border border-border bg-card text-card-foreground lg:sticky lg:top-24">
                  <div className="relative aspect-[16/10] bg-muted">
                    {selected.images[0] ? (
                      <Image
                        src={selected.images[0]}
                        alt={selected.name}
                        fill
                        sizes="(max-width: 1023px) 100vw, 60vw"
                        className="object-cover"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-sm text-muted-foreground">
                        No photo available
                      </div>
                    )}
                    <span className="absolute left-3 top-3 rounded-full bg-background/90 px-3 py-1 text-xs font-medium text-foreground">
                      Apartment
                    </span>
                  </div>
                  <div className="space-y-5 p-6">
                    <div>
                      <h2 className="text-2xl font-bold tracking-tight">{selected.name}</h2>
                      <p className="mt-2 text-muted-foreground">{placeOf(selected)}</p>
                    </div>
                    <Price property={selected} large />
                    {selected.description && (
                      <p className="leading-7 text-muted-foreground">{selected.description}</p>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <Link
                        href={routes.listing({ kind: 'apartment', id: selected.id })}
                        className="inline-flex min-h-11 items-center justify-center rounded-md border border-border px-5 text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        View listing
                      </Link>
                      {selected.price !== null &&
                        (bookHref ? (
                          <Link
                            href={bookHref}
                            aria-label={`Book ${selected.name}`}
                            className={BOOK_CLASS}
                          >
                            Book
                          </Link>
                        ) : (
                          <button
                            type="button"
                            disabled
                            aria-label={`Book ${selected.name}`}
                            className={`${BOOK_CLASS} cursor-wait opacity-60`}
                          >
                            Book
                          </button>
                        ))}
                    </div>
                  </div>
                </article>
              </RentReveal>
            </div>
          )}
        </div>
      </main>
    </RentMotion>
  );
}

export default function SuggestionsPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-background" />}>
      <SuggestionsView />
    </Suspense>
  );
}
