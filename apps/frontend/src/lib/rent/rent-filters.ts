import type { HotelListing } from "@/@types/hotel";
import { PROVINCES } from "./property-listing";

/**
 * /rent filters, kept in the URL so links (home page, header search, Back)
 * restore them. Parameter names stay compatible with earlier links:
 * kind (now also a comma list), location, minPrice, maxPrice; plus
 * locations (one parameter per location) and sort.
 */
export type StayKind = "apartment" | "hotel";
export type SortOption = "relevance" | "price-low" | "price-high";

export const STAY_KINDS: readonly StayKind[] = ["apartment", "hotel"];
export const STAY_KIND_LABELS: Record<StayKind, string> = {
  apartment: "Apartments",
  hotel: "Hotels",
};
export const SORT_OPTIONS: readonly SortOption[] = [
  "relevance",
  "price-low",
  "price-high",
];

export interface RentFilters {
  /** Empty means every stay type. */
  kinds: StayKind[];
  /** Free text from the home or header search; matches address and province. */
  location: string;
  /** Provinces picked in the sidebar or the destinations strip. */
  locations: string[];
  minPrice?: number;
  maxPrice?: number;
  sort: SortOption;
}

export const RENT_FILTER_KEYS = [
  "kind",
  "location",
  "locations",
  "minPrice",
  "maxPrice",
  "sort",
] as const;

const isProvince = (value: string) => PROVINCES.includes(value);

/**
 * One `locations` parameter per location, so a city like "San Francisco, CA"
 * survives. Earlier links joined provinces with commas; a value is split only
 * when every part is a province, since province names have no commas.
 */
function readLocations(params: URLSearchParams): string[] {
  const locations = params.getAll("locations").flatMap((value) => {
    const parts = value.split(",").map((part) => part.trim());
    return parts.length > 1 && parts.every(isProvince) ? parts : [value.trim()];
  });
  return [...new Set(locations.filter(Boolean))];
}

const readPrice = (value: string | null): number | undefined => {
  if (value === null || value.trim() === "") return undefined;
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? price : undefined;
};

export function parseRentFilters(params: URLSearchParams): RentFilters {
  const sort = params.get("sort");
  const kinds = (params.get("kind") ?? "").split(",");
  return {
    // One value from earlier links, or a comma list from the checkboxes.
    kinds: STAY_KINDS.filter((kind) => kinds.includes(kind)),
    location: params.get("location")?.trim() ?? "",
    locations: readLocations(params),
    minPrice: readPrice(params.get("minPrice")),
    maxPrice: readPrice(params.get("maxPrice")),
    sort: SORT_OPTIONS.includes(sort as SortOption)
      ? (sort as SortOption)
      : "relevance",
  };
}

/** The query for `filters`, keeping any unrelated parameters of `current`. */
export function rentFiltersToQuery(
  filters: RentFilters,
  current: URLSearchParams = new URLSearchParams(),
): URLSearchParams {
  const query = new URLSearchParams(current.toString());
  for (const key of RENT_FILTER_KEYS) query.delete(key);

  const kinds = STAY_KINDS.filter((kind) => filters.kinds.includes(kind));
  if (kinds.length) query.set("kind", kinds.join(","));
  if (filters.location) query.set("location", filters.location);
  for (const location of filters.locations) query.append("locations", location);
  if (filters.minPrice !== undefined) {
    query.set("minPrice", String(filters.minPrice));
  }
  if (filters.maxPrice !== undefined) {
    query.set("maxPrice", String(filters.maxPrice));
  }
  if (filters.sort !== "relevance") query.set("sort", filters.sort);
  return query;
}

/** How many filters narrow the results (the badge on the mobile button). */
export function activeFilterCount(filters: RentFilters): number {
  return (
    filters.kinds.length +
    (filters.location ? 1 : 0) +
    filters.locations.length +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0)
  );
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase();

type Facet = "kinds" | "location" | "locations" | "price";

function matches(
  listing: HotelListing,
  filters: RentFilters,
  ignore?: Facet,
): boolean {
  if (
    ignore !== "kinds" &&
    filters.kinds.length &&
    !(listing.kind && filters.kinds.includes(listing.kind))
  ) {
    return false;
  }
  if (
    ignore !== "location" &&
    filters.location &&
    !normalize(
      `${listing.address} ${listing.city ?? ""} ${listing.location}`,
    ).includes(
      normalize(filters.location),
    )
  ) {
    return false;
  }
  if (
    ignore !== "locations" &&
    filters.locations.length &&
    !filters.locations.includes(listing.location)
  ) {
    return false;
  }
  if (
    ignore !== "price" &&
    (filters.minPrice !== undefined || filters.maxPrice !== undefined)
  ) {
    if (listing.priceAvailable === false) return false;
    if (filters.minPrice !== undefined && listing.price < filters.minPrice) {
      return false;
    }
    if (filters.maxPrice !== undefined && listing.price > filters.maxPrice) {
      return false;
    }
  }
  return true;
}

/** The listings that pass every filter, in the chosen order. */
export function applyRentFilters(
  listings: HotelListing[],
  filters: RentFilters,
): HotelListing[] {
  const results = listings.filter((listing) => matches(listing, filters));
  if (filters.sort === "relevance") return results;

  const direction = filters.sort === "price-low" ? 1 : -1;
  // Stable sort; listings without a rate go last either way.
  return results
    .map((listing, index) => ({ listing, index }))
    .sort((left, right) => {
      const leftPriced = left.listing.priceAvailable !== false;
      const rightPriced = right.listing.priceAvailable !== false;
      if (leftPriced !== rightPriced) return leftPriced ? -1 : 1;
      return (
        direction * (left.listing.price - right.listing.price) ||
        left.index - right.index
      );
    })
    .map(({ listing }) => listing);
}

export interface RentFacets {
  /** Results per stay type, with every other filter applied. */
  kinds: Record<StayKind, number>;
  /** Results per province, with every other filter applied, most first. */
  locations: Array<{ location: string; count: number; imageUrl?: string }>;
  /** Rates with every other filter applied, for the slider histogram. */
  prices: number[];
  /** Slider range: 0 to the highest rate, rounded up to a round number. */
  priceBounds: { min: number; max: number; step: number };
}

const niceCeiling = (value: number) => {
  if (value <= 0) return 100;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / magnitude) * magnitude;
};

export function rentFacets(
  listings: HotelListing[],
  filters: RentFilters,
): RentFacets {
  const kinds: Record<StayKind, number> = { apartment: 0, hotel: 0 };
  for (const listing of listings) {
    if (listing.kind && matches(listing, filters, "kinds")) {
      kinds[listing.kind] += 1;
    }
  }

  const locations = new Map<string, { count: number; imageUrl?: string }>();
  for (const listing of listings) {
    if (!listing.location || !matches(listing, filters, "locations")) continue;
    const entry = locations.get(listing.location) ?? { count: 0 };
    entry.count += 1;
    // Real photos only: the listing mapper's placeholder is not a destination.
    const photo = listing.images.find((image) => /^https?:\/\//i.test(image));
    entry.imageUrl ??= photo;
    locations.set(listing.location, entry);
  }

  const prices = listings
    .filter((listing) => listing.priceAvailable !== false)
    .map((listing) => listing.price);
  const max = niceCeiling(Math.max(0, ...prices));

  return {
    kinds,
    locations: [...locations.entries()]
      .map(([location, entry]) => ({ location, ...entry }))
      .sort(
        (left, right) =>
          right.count - left.count ||
          left.location.localeCompare(right.location),
      ),
    prices: listings
      .filter(
        (listing) =>
          listing.priceAvailable !== false &&
          matches(listing, filters, "price"),
      )
      .map((listing) => listing.price),
    priceBounds: { min: 0, max, step: Math.max(1, max / 100) },
  };
}

/** "San José", "San José and Heredia", "3 locations", or "all locations". */
export function describeLocations(locations: readonly string[]): string {
  if (locations.length === 0) return "all locations";
  if (locations.length === 1) return locations[0];
  if (locations.length === 2) return `${locations[0]} and ${locations[1]}`;
  return `${locations.length} locations`;
}
