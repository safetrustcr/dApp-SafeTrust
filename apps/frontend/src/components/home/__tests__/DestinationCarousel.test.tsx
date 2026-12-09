// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicRentalProperty } from "@safetrust/types";
import DestinationCarousel, {
  DestinationStrip,
  destinationsFromListings,
} from "../DestinationCarousel";

const listingsState: {
  current: {
    properties: PublicRentalProperty[];
    loading: boolean;
    error: string;
  };
} = { current: { properties: [], loading: false, error: "" } };

const refetch = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-listings", () => ({
  useListings: () => ({ ...listingsState.current, refetch }),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

function listing(
  id: string,
  city: string,
  images: string[] = [],
): PublicRentalProperty {
  return {
    id,
    kind: "apartment",
    name: `Stay ${id}`,
    description: null,
    address: `${id} Main St`,
    city,
    price: 100,
    images,
  };
}

afterEach(cleanup);

describe("destinationsFromListings", () => {
  it("groups by city, most listings first, then alphabetically", () => {
    const destinations = destinationsFromListings([
      listing("1", "Heredia"),
      listing("2", "San José"),
      listing("3", "San José"),
      listing("4", "Alajuela"),
    ]);

    expect(destinations.map(({ city, listings }) => [city, listings])).toEqual([
      ["San José", 2],
      ["Alajuela", 1],
      ["Heredia", 1],
    ]);
  });

  it("uses the first listing image found for the city and skips blank cities", () => {
    const destinations = destinationsFromListings([
      listing("1", "San José"),
      listing("2", "San José", ["https://img.example/a.jpg"]),
      listing("3", "San José", ["https://img.example/b.jpg"]),
      listing("4", "  "),
    ]);

    expect(destinations).toEqual([
      { city: "San José", listings: 3, imageUrl: "https://img.example/a.jpg" },
    ]);
  });

  it("skips blank images so a later listing can supply the photo", () => {
    const destinations = destinationsFromListings([
      listing("1", "Heredia", ["", "  "]),
      listing("2", "Heredia", ["https://img.example/h.jpg"]),
      listing("3", "Cartago", [""]),
    ]);

    expect(destinations).toEqual([
      { city: "Heredia", listings: 2, imageUrl: "https://img.example/h.jpg" },
      { city: "Cartago", listings: 1, imageUrl: undefined },
    ]);
  });
});

describe("DestinationCarousel", () => {
  it("shows a loading state", () => {
    listingsState.current = { properties: [], loading: true, error: "" };
    render(<DestinationCarousel />);
    expect(screen.getByRole("status", { name: "Loading destinations" })).toBeTruthy();
  });

  it("offers a retry when listings fail", () => {
    listingsState.current = { properties: [], loading: false, error: "API down" };
    render(<DestinationCarousel />);
    expect(screen.getByRole("alert").textContent).toContain("couldn't load destinations");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("says so when nothing is listed", () => {
    listingsState.current = { properties: [], loading: false, error: "" };
    render(<DestinationCarousel />);
    expect(screen.getByText(/No stays are listed yet/)).toBeTruthy();
  });

  it("links to every stay when the listings have no city to group by", () => {
    listingsState.current = {
      properties: [listing("1", ""), listing("2", "  ")],
      loading: false,
      error: "",
    };
    render(<DestinationCarousel />);
    expect(screen.queryByText(/No stays are listed yet/)).toBeNull();
    expect(screen.getByRole("link", { name: "Browse all stays" }).getAttribute("href")).toBe(
      "/rent",
    );
  });

  it("shows the cities of the loaded listings", () => {
    listingsState.current = {
      properties: [listing("1", "Heredia")],
      loading: false,
      error: "",
    };
    render(<DestinationCarousel />);
    expect(screen.getByRole("link", { name: /Heredia/ })).toBeTruthy();
  });
});

describe("DestinationStrip", () => {
  it("links each city to /rent filtered by that city", () => {
    render(
      <DestinationStrip
        properties={[listing("1", "San José"), listing("2", "San José")]}
      />,
    );

    const list = screen.getByRole("list", {
      name: "Destinations with listings",
    });
    const link = within(list).getByRole("link", { name: /San José/ });
    expect(link.getAttribute("href")).toBe("/rent?location=San+Jos%C3%A9");
    expect(link.textContent).toContain("2 stays");
  });
});
