import { describe, expect, it } from "vitest";
import type { HotelListing } from "@/@types/hotel";
import {
  activeFilterCount,
  applyRentFilters,
  describeLocations,
  parseRentFilters,
  rentFacets,
  rentFiltersToQuery,
  type RentFilters,
} from "./rent-filters";

function listing(overrides: Partial<HotelListing>): HotelListing {
  return {
    id: "id",
    kind: "apartment",
    name: "Stay",
    address: "Calle 1",
    description: "",
    price: 100,
    priceAvailable: true,
    pricePeriod: "month",
    promoted: false,
    images: ["/img/room1.png"],
    location: "San José",
    category: "Uncategorized",
    bedrooms: 0,
    bathrooms: 0,
    petFriendly: false,
    amenitiesKnown: false,
    owner: { name: "", avatar: "" },
    ...overrides,
  } as HotelListing;
}

const filters = (overrides: Partial<RentFilters> = {}): RentFilters => ({
  kinds: [],
  location: "",
  locations: [],
  sort: "relevance",
  ...overrides,
});

const LISTINGS = [
  listing({ id: "a1", kind: "apartment", price: 1200, location: "San José" }),
  listing({ id: "a2", kind: "apartment", price: 950, location: "Heredia" }),
  listing({ id: "h1", kind: "hotel", price: 80, location: "San José" }),
  listing({
    id: "h2",
    kind: "hotel",
    price: 0,
    priceAvailable: false,
    location: "San José",
    address: "Calle 42, Sabana Norte",
  }),
];

const ids = (results: HotelListing[]) => results.map((item) => item.id);

describe("URL round trip", () => {
  it("reads the parameters earlier links already use", () => {
    expect(
      parseRentFilters(
        new URLSearchParams("kind=hotel&location=Sabana&minPrice=50&maxPrice=x"),
      ),
    ).toEqual(
      filters({ kinds: ["hotel"], location: "Sabana", minPrice: 50 }),
    );
  });

  it("ignores unknown kinds and sorts", () => {
    expect(
      parseRentFilters(new URLSearchParams("kind=castle&sort=random")),
    ).toEqual(filters());
  });

  it("writes only non-default values and keeps unrelated parameters", () => {
    const query = rentFiltersToQuery(
      filters({
        kinds: ["apartment", "hotel"],
        locations: ["San José", "Heredia"],
        maxPrice: 500,
        sort: "price-low",
      }),
      new URLSearchParams("kind=hotel&ref=home"),
    );
    expect(query.toString()).toBe(
      "ref=home&kind=apartment%2Chotel&locations=San+Jos%C3%A9&locations=Heredia&maxPrice=500&sort=price-low",
    );
    expect(parseRentFilters(query)).toEqual(
      filters({
        kinds: ["apartment", "hotel"],
        locations: ["San José", "Heredia"],
        maxPrice: 500,
        sort: "price-low",
      }),
    );
  });

  it("keeps a location whose name contains a comma", () => {
    const query = rentFiltersToQuery(
      filters({ locations: ["San Francisco, CA", "Heredia"] }),
    );
    expect(parseRentFilters(query).locations).toEqual([
      "San Francisco, CA",
      "Heredia",
    ]);
  });

  it("still reads earlier comma-joined province links", () => {
    expect(
      parseRentFilters(new URLSearchParams("locations=San+Jos%C3%A9%2CHeredia"))
        .locations,
    ).toEqual(["San José", "Heredia"]);
  });
});

describe("applyRentFilters", () => {
  it("filters by stay type, province and free text (accent-insensitive)", () => {
    expect(ids(applyRentFilters(LISTINGS, filters({ kinds: ["hotel"] })))).toEqual(
      ["h1", "h2"],
    );
    expect(
      ids(applyRentFilters(LISTINGS, filters({ locations: ["Heredia"] }))),
    ).toEqual(["a2"]);
    expect(
      ids(applyRentFilters(LISTINGS, filters({ location: "san jose" }))),
    ).toEqual(["a1", "h1", "h2"]);
  });

  it("finds a listing by its own city when its province comes from the address", () => {
    const escazu = listing({
      id: "esc",
      kind: "hotel",
      city: "Escazú",
      address: "123 Main St, San José",
      location: "San José",
    });
    expect(
      ids(applyRentFilters([...LISTINGS, escazu], filters({ location: "Escazú" }))),
    ).toEqual(["esc"]);
  });

  it("drops listings without a rate once a price filter is set", () => {
    expect(
      ids(applyRentFilters(LISTINGS, filters({ minPrice: 0, maxPrice: 1000 }))),
    ).toEqual(["a2", "h1"]);
  });

  it("sorts by price, unpriced listings last", () => {
    expect(
      ids(applyRentFilters(LISTINGS, filters({ sort: "price-low" }))),
    ).toEqual(["h1", "a2", "a1", "h2"]);
    expect(
      ids(applyRentFilters(LISTINGS, filters({ sort: "price-high" }))),
    ).toEqual(["a1", "a2", "h1", "h2"]);
  });
});

describe("rentFacets", () => {
  it("counts each option with the other filters applied", () => {
    const facets = rentFacets(
      LISTINGS,
      filters({ kinds: ["apartment"], locations: ["Heredia"] }),
    );
    // Stay types ignore the type filter but keep the province.
    expect(facets.kinds).toEqual({ apartment: 1, hotel: 0 });
    // Provinces ignore the province filter but keep the type.
    expect(facets.locations.map(({ location, count }) => [location, count])).toEqual([
      ["Heredia", 1],
      ["San José", 1],
    ]);
  });

  it("uses only real photos for destinations", () => {
    const facets = rentFacets(
      [
        listing({ id: "1", images: ["/img/room1.png"] }),
        listing({ id: "2", images: ["https://img.example/a.jpg"] }),
      ],
      filters(),
    );
    expect(facets.locations).toEqual([
      { location: "San José", count: 2, imageUrl: "https://img.example/a.jpg" },
    ]);
  });

  it("lists the rates the other filters allow", () => {
    expect(
      rentFacets(LISTINGS, filters({ kinds: ["hotel"], maxPrice: 10 })).prices,
    ).toEqual([80]);
  });

  it("rounds the price range up from the highest rate", () => {
    expect(rentFacets(LISTINGS, filters()).priceBounds).toEqual({
      min: 0,
      max: 2000,
      step: 20,
    });
    expect(rentFacets([], filters()).priceBounds.max).toBe(100);
  });
});

describe("helpers", () => {
  it("counts active filters", () => {
    expect(activeFilterCount(filters())).toBe(0);
    expect(
      activeFilterCount(
        filters({
          kinds: ["hotel"],
          location: "x",
          locations: ["A", "B"],
          maxPrice: 10,
        }),
      ),
    ).toBe(5);
  });

  it("describes the selected locations", () => {
    expect(describeLocations([])).toBe("all locations");
    expect(describeLocations(["San José"])).toBe("San José");
    expect(describeLocations(["San José", "Heredia"])).toBe(
      "San José and Heredia",
    );
    expect(describeLocations(["A", "B", "C"])).toBe("3 locations");
  });
});
