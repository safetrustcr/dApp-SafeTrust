"use client";

import { useState } from "react";
import {
  STAY_KIND_LABELS,
  STAY_KINDS,
  type RentFacets,
  type RentFilters,
  type StayKind,
} from "@/lib/rent/rent-filters";
import { FilterChecklist } from "./FilterChecklist";
import { PriceRangeSlider } from "./PriceRangeSlider";

export interface FilterSidebarProps {
  filters: RentFilters;
  facets: RentFacets;
  onChange: (patch: Partial<RentFilters>) => void;
  onReset: () => void;
  /**
   * Changes whenever the page resets the filters (any reset button), so a
   * price change still waiting to commit is dropped with the slider.
   */
  resetKey?: number;
  className?: string;
}

const toggle = <T,>(items: readonly T[], item: T): T[] =>
  items.includes(item)
    ? items.filter((value) => value !== item)
    : [...items, item];

/** Apartments rent by the month and hotels by the night. */
function priceUnit(kinds: readonly StayKind[]): string {
  if (kinds.length === 1) return kinds[0] === "hotel" ? "per night" : "per month";
  return "per night or month";
}

/** Filter controls shared by the desktop sidebar and the mobile drawer. */
export function FilterSidebar({
  filters,
  facets,
  onChange,
  onReset,
  resetKey = 0,
  className,
}: FilterSidebarProps) {
  // Remounting the slider on Clear all drops a change still waiting to commit.
  const [resetCount, setResetCount] = useState(0);
  const bounds = facets.priceBounds;
  // A selected location the other filters now exclude stays listed (count 0),
  // so it can still be unchecked on its own.
  const listed = new Set(facets.locations.map(({ location }) => location));
  const locationOptions = [
    ...facets.locations,
    ...filters.locations
      .filter((location) => !listed.has(location))
      .map((location) => ({ location, count: 0 })),
  ];

  return (
    <div className={className}>
      <div className="space-y-6 divide-y divide-border [&>*:not(:first-child)]:pt-6">
        <div>
          <FilterChecklist
            legend="Stay type"
            options={STAY_KINDS.map((kind) => ({
              value: kind,
              label: STAY_KIND_LABELS[kind],
              count: facets.kinds[kind],
            }))}
            selected={filters.kinds}
            onToggle={(kind) => onChange({ kinds: toggle(filters.kinds, kind) })}
          />
        </div>

        <section aria-label="Price range">
          <h2 className="text-sm font-semibold text-foreground">Price range</h2>
          <PriceRangeSlider
            key={`${resetKey}:${resetCount}`}
            min={Math.min(filters.minPrice ?? bounds.min, bounds.max)}
            max={Math.min(filters.maxPrice ?? bounds.max, bounds.max)}
            bounds={bounds}
            prices={facets.prices}
            unit={priceUnit(filters.kinds)}
            onChange={({ min, max }) =>
              // A handle at its end means no limit on that side.
              onChange({
                minPrice: min > bounds.min ? min : undefined,
                maxPrice: max < bounds.max ? max : undefined,
              })
            }
          />
        </section>

        {/* A legend sits on its fieldset's border, so the divider goes outside. */}
        <div>
          <FilterChecklist
            legend="Location"
            options={locationOptions.map(({ location, count }) => ({
              value: location,
              label: location,
              count,
            }))}
            selected={filters.locations}
            onToggle={(location) =>
              onChange({ locations: toggle(filters.locations, location) })
            }
          />
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          setResetCount((count) => count + 1);
          onReset();
        }}
        className="mt-6 w-full text-left text-sm font-medium text-primary hover:text-primary/80 dark:text-orange-300"
      >
        Clear all filters
      </button>
    </div>
  );
}
