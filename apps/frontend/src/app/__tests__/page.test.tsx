// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import HomePage from "../page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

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
  useListings: () => ({
    properties: [
      {
        id: "1",
        kind: "apartment",
        name: "Stay 1",
        description: null,
        address: "1 Main St",
        city: "San José",
        price: 100,
        images: [],
      },
    ],
    loading: false,
    error: "",
    refetch: vi.fn(),
  }),
}));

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

afterEach(cleanup);

describe("HomePage", () => {
  it("renders the hero with its two calls to action", () => {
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
  });

  it("matches the new design: no search box or featured grid", () => {
    render(<HomePage />);

    expect(screen.queryByLabelText("City or neighborhood")).toBeNull();
    expect(screen.queryByText("Featured stays")).toBeNull();
  });

  it("shows destinations from real listings, partners and escrow steps", () => {
    render(<HomePage />);

    expect(screen.getByText("Popular destinations")).toBeTruthy();
    expect(screen.getByRole("link", { name: /San José/ })).toBeTruthy();
    expect(screen.getByText("Supported by")).toBeTruthy();
    expect(
      screen.getAllByRole("listitem").some((item) =>
        item.textContent?.includes("Released at check-out"),
      ),
    ).toBe(true);
  });

  it("has no dead mobile menu button: the home page has no sidebar", () => {
    render(<HomePage />);
    expect(
      screen.queryByRole("button", { name: "Toggle navigation menu" }),
    ).toBeNull();
  });
});
