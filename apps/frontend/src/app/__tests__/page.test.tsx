// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicRentalProperty } from "@safetrust/types";
import HomePage from "../page";

const push = vi.fn();
const refetch = vi.fn();
const listingsState: {
  current: {
    properties: PublicRentalProperty[];
    loading: boolean;
    error: string;
  };
} = { current: { properties: [], loading: false, error: "" } };

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

// The header reads the Firebase/Pollar session; render it signed out.
vi.mock("@/lib/session/use-session-view", () => ({
  useSessionView: () => ({
    status: "unauthenticated",
    displayName: null,
    avatarUrl: null,
    roles: [],
    activeRole: null,
    walletAddress: null,
  }),
}));

vi.mock("@/components/layouts/SearchHeader", () => ({
  SearchHeader: () => null,
}));

vi.mock("@/hooks/use-listings", () => ({
  useListings: () => ({ ...listingsState.current, refetch }),
}));

function listing(id: string, city = "San José"): PublicRentalProperty {
  return {
    id,
    kind: "apartment",
    name: `Stay ${id}`,
    description: null,
    address: `${id} Main St`,
    city,
    price: 100,
    images: [],
  };
}

beforeAll(() => {
  // motion's useInView and useReducedMotion need these browser APIs.
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", NoopObserver);
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList,
  );
});

beforeEach(() => {
  push.mockReset();
  refetch.mockReset();
  listingsState.current = { properties: [], loading: false, error: "" };
});

afterEach(cleanup);

describe("HomePage", () => {
  it("renders the hero, calls to action and escrow steps", () => {
    render(<HomePage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /deposit protected by escrow on Stellar/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Find a place" }).getAttribute("href"),
    ).toBe("/rent");
    // Hero and footer both link here, through the dApp login's ?next= param.
    const listLinks = screen.getAllByRole("link", {
      name: "List your property",
    });
    expect(listLinks).toHaveLength(2);
    for (const link of listLinks) {
      expect(link.getAttribute("href")).toBe(
        "/login?next=%2Fdashboard%2Fapartments%2Fnew",
      );
    }
    expect(screen.getByText("Released at check-out")).toBeTruthy();
  });

  it("has no dead mobile menu button: the home page has no sidebar", () => {
    render(<HomePage />);
    expect(
      screen.queryByRole("button", { name: "Toggle navigation menu" }),
    ).toBeNull();
  });

  it("searches /rent by location", () => {
    render(<HomePage />);

    fireEvent.change(screen.getByLabelText("City or neighborhood"), {
      target: { value: "  Heredia " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search stays" }));

    expect(push).toHaveBeenCalledWith("/rent?location=Heredia");
  });

  it("shows a loading state without destinations", () => {
    listingsState.current = { properties: [], loading: true, error: "" };
    render(<HomePage />);

    expect(
      screen.getByRole("status", { name: "Loading featured stays" }),
    ).toBeTruthy();
    expect(screen.queryByText("Popular destinations")).toBeNull();
  });

  it("shows an error with a retry", () => {
    listingsState.current = {
      properties: [],
      loading: false,
      error: "Cannot reach the SafeTrust API.",
    };
    render(<HomePage />);

    expect(screen.getByRole("alert").textContent).toContain(
      "couldn't load stays",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows an empty state when there are no listings", () => {
    render(<HomePage />);
    expect(screen.getByText("No stays are available right now.")).toBeTruthy();
  });

  it("features at most six real listings and groups them into destinations", () => {
    listingsState.current = {
      properties: Array.from({ length: 8 }, (_, index) =>
        listing(String(index + 1), index < 5 ? "San José" : "Heredia"),
      ),
      loading: false,
      error: "",
    };
    render(<HomePage />);

    expect(screen.getAllByText(/^Stay \d$/)).toHaveLength(6);
    expect(screen.getByText("Popular destinations")).toBeTruthy();
    expect(screen.getByText("5 stays")).toBeTruthy();
    expect(screen.getByText("3 stays")).toBeTruthy();
  });
});
