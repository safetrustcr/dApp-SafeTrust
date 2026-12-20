"use client";

import Link from "next/link";
import type { PublicRentalProperty } from "@safetrust/types";
import { Image } from "@/components/ui/image";
import { Skeleton } from "@/components/ui/skeleton";
import { useListings } from "@/hooks/use-listings";
import { routes } from "@/lib/routes";

/** Listings sampled from apps/api to build the strip. */
const LISTING_SAMPLE = 24;

/** One place there is something to book, and how much. */
export interface Destination {
  city: string;
  listings: number;
  imageUrl?: string;
}

/**
 * Group the public listings by city. Derived from the same listings the page
 * shows, so a destination disappears on its own when its last listing goes,
 * and its photo is one of its own listings' images (no stock imagery).
 */
export function destinationsFromListings(
  properties: PublicRentalProperty[],
): Destination[] {
  const byCity = new Map<string, Destination>();
  for (const property of properties) {
    const city = property.city.trim();
    if (!city) continue;
    const current = byCity.get(city) ?? { city, listings: 0 };
    current.listings += 1;
    // A blank stored image is no photo: a later listing may still fill it.
    current.imageUrl ||= property.images.find((image) => image.trim() !== "");
    byCity.set(city, current);
  }

  return [...byCity.values()].sort(
    (left, right) =>
      right.listings - left.listings || left.city.localeCompare(right.city),
  );
}

const HEADING_ID = "home-destinations";

/**
 * A horizontally scrollable strip of the cities that currently have listings,
 * each linking into /rent filtered by that city. Listings come from apps/api
 * (/api/listings), with loading, empty and error states of their own.
 */
export default function DestinationCarousel() {
  const { properties, loading, error, refetch } = useListings({
    limit: LISTING_SAMPLE,
  });
  const destinations = destinationsFromListings(properties);

  return (
    <section aria-labelledby={HEADING_ID} className="mx-auto max-w-5xl">
      <h2
        id={HEADING_ID}
        className="home-ink mb-6 text-center text-3xl font-bold"
      >
        Popular destinations
      </h2>
      {loading ? (
        <div
          role="status"
          aria-label="Loading destinations"
          className="flex gap-4 overflow-hidden px-2 pb-4 pt-3"
        >
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-40 w-56 shrink-0 rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="home-glass mx-auto max-w-md rounded-2xl p-6 text-center"
        >
          <p className="home-ink">We couldn&apos;t load destinations.</p>
          <button
            type="button"
            onClick={refetch}
            className="mt-3 font-semibold text-orange-700 underline underline-offset-4 dark:text-orange-300"
          >
            Try again
          </button>
        </div>
      ) : properties.length === 0 ? (
        <p className="home-glass mx-auto max-w-md rounded-2xl p-6 text-center text-muted-foreground">
          No stays are listed yet. New destinations appear here as hosts list
          them.
        </p>
      ) : destinations.length === 0 ? (
        // Stays exist, but none names its city yet.
        <p className="home-glass mx-auto max-w-md rounded-2xl p-6 text-center text-muted-foreground">
          We can&apos;t group these stays by destination yet.{" "}
          <Link
            href={routes.rent()}
            className="font-semibold text-foreground underline underline-offset-4"
          >
            Browse all stays
          </Link>
        </p>
      ) : (
        <DestinationList destinations={destinations} />
      )}
    </section>
  );
}

/** The strip itself, for already-loaded listings. */
export function DestinationStrip({
  properties,
}: {
  properties: PublicRentalProperty[];
}) {
  const destinations = destinationsFromListings(properties);
  return destinations.length ? (
    <DestinationList destinations={destinations} />
  ) : null;
}

function DestinationList({ destinations }: { destinations: Destination[] }) {
  return (
    <ul
      className="flex snap-x snap-mandatory scroll-px-2 gap-4 overflow-x-auto px-2 pb-4 pt-3"
      aria-label="Destinations with listings"
    >
      {destinations.map(({ city, listings, imageUrl }) => (
        <li key={city} className="w-56 shrink-0 snap-start">
          <Link
            href={routes.rent(new URLSearchParams({ location: city }))}
            className="home-destination focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span className="home-destination-photo bg-muted">
              {imageUrl && (
                <Image
                  src={imageUrl}
                  alt=""
                  fill
                  sizes="224px"
                  className="object-cover"
                />
              )}
              <span className="home-destination-frost block">
                <span className="home-ink block text-lg font-semibold">
                  {city}
                </span>
                <span className="home-ink mt-0.5 block text-sm">
                  {listings} {listings === 1 ? "stay" : "stays"}
                </span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
