"use client";

import Link from "next/link";
import type { PublicRentalProperty } from "@safetrust/types";
import { Image } from "@/components/ui/image";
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
    current.imageUrl ??= property.images[0];
    byCity.set(city, current);
  }

  return [...byCity.values()].sort(
    (left, right) =>
      right.listings - left.listings || left.city.localeCompare(right.city),
  );
}

/**
 * A horizontally scrollable strip of the cities that currently have listings,
 * each linking into /rent filtered by that city. Listings come from apps/api
 * (/api/listings); while they load, or if they fail, the strip stays hidden.
 */
export default function DestinationCarousel() {
  const { properties, loading, error } = useListings({ limit: LISTING_SAMPLE });
  return loading || error ? null : <DestinationStrip properties={properties} />;
}

/** The strip itself, for already-loaded listings. */
export function DestinationStrip({
  properties,
}: {
  properties: PublicRentalProperty[];
}) {
  const destinations = destinationsFromListings(properties);

  if (destinations.length === 0) return null;

  return (
    <div className="mx-auto max-w-5xl">
      <h2 className="home-ink mb-6 text-center text-3xl font-bold">
        Popular destinations
      </h2>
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
    </div>
  );
}
