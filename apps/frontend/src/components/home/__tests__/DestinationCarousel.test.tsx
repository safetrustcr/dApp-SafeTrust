// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicRentalProperty } from "@safetrust/types";
import DestinationCarousel, {
  destinationsFromListings,
} from "../DestinationCarousel";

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

    expect(destinations.map(({ city, listings }) => [city, listings])).toEqual(
      [
        ["San José", 2],
        ["Alajuela", 1],
        ["Heredia", 1],
      ],
    );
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
});

describe("DestinationCarousel", () => {
  it("renders nothing without listings", () => {
    const { container } = render(<DestinationCarousel properties={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("links each city to /rent filtered by that city", () => {
    render(
      <DestinationCarousel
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
