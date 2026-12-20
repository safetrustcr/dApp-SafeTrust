"use client";

import { useId } from "react";
import { MapPin } from "lucide-react";
import { Image } from "@/components/ui/image";
import { cn } from "@/lib/utils";
import type { RentFacets } from "@/lib/rent/rent-filters";

interface LocationStripProps {
  locations: RentFacets["locations"];
  selected: readonly string[];
  /** A location to toggle, or null for every location. */
  onSelect: (location: string | null) => void;
}

const tile =
  "relative flex aspect-square w-28 snap-start flex-col overflow-hidden rounded-2xl text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-32";

/** Destinations from the real listings, as one-tap location filters. */
export function LocationStrip({
  locations,
  selected,
  onSelect,
}: LocationStripProps) {
  const headingId = useId();
  if (locations.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="w-full min-w-0">
      <h2
        id={headingId}
        className="mb-3 text-lg font-bold text-foreground sm:text-xl"
      >
        Destinations
      </h2>
      <ul
        aria-label="Destination choices"
        className="no-scrollbar flex w-full min-w-0 snap-x snap-mandatory scroll-px-2 gap-4 overflow-x-auto p-2 pb-3"
      >
        <li className="shrink-0">
          <button
            type="button"
            aria-pressed={selected.length === 0}
            onClick={() => onSelect(null)}
            className={cn(
              tile,
              "items-center justify-center gap-2 border-2 border-dashed px-3 text-center text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary dark:aria-pressed:text-orange-300",
            )}
          >
            <MapPin className="h-6 w-6" aria-hidden="true" />
            All destinations
          </button>
        </li>
        {locations.map(({ location, count, imageUrl }) => {
          const isSelected = selected.includes(location);
          return (
            <li key={location} className="shrink-0">
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={`${location}, ${count} ${count === 1 ? "stay" : "stays"}`}
                onClick={() => onSelect(location)}
                className={cn(
                  tile,
                  "justify-end bg-gradient-to-br from-orange-500 to-sky-700 text-left text-white",
                  isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                )}
              >
                {imageUrl ? (
                  <Image
                    src={imageUrl}
                    alt=""
                    fill
                    sizes="128px"
                    className="object-cover"
                  />
                ) : (
                  <MapPin
                    aria-hidden="true"
                    className="absolute right-3 top-3 h-5 w-5 opacity-80"
                  />
                )}
                <span className="relative bg-gradient-to-t from-black/70 to-transparent p-3 pt-6">
                  <span className="block leading-tight">{location}</span>
                  <span className="block text-xs font-normal opacity-90">
                    {count} {count === 1 ? "stay" : "stays"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
