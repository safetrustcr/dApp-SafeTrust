// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { RoleEscrowDashboard, type EscrowData } from "../RoleEscrowDashboard";

vi.mock("next/link", () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));
vi.mock("next/dynamic", () => ({ default: () => () => <p>Analytics panel</p> }));
vi.mock("@/components/auth/hooks/auth.hook", () => ({
  useAuthUser: () => ({ user: { email: "host@example.com" }, loading: false }),
}));

beforeAll(() => {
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

const escrow = (overrides: Partial<EscrowData> = {}): EscrowData => ({
  id: "escrow-uuid",
  contractId: "CCONTRACT",
  status: "funded",
  amount: 250,
  asset: { code: "USDC" },
  metadata: {
    bookingId: "booking-1",
    apartmentId: "apartment-uuid",
    hotelName: "Sabana loft",
    checkInDate: "",
    checkOutDate: "",
  },
  marker: "GABCDEFGHIJKLMNOP",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...overrides,
});

const stats = { total: 3, active: 2, completed: 1, totalValue: 1500 };

describe("RoleEscrowDashboard", () => {
  it("shows the live stats and the signed-in user's email", () => {
    render(<RoleEscrowDashboard userRole="hotel" escrows={[escrow()]} dashboardStats={stats} />);
    expect(screen.getByRole("heading", { level: 1, name: "Escrow Dashboard" })).toBeTruthy();
    expect(screen.getByText("$1,500")).toBeTruthy();
    expect(screen.getByText("host@example.com")).toBeTruthy();
    expect(screen.queryByText("hotel@safetrust.com")).toBeNull();
  });

  it("opens an escrow on its detail page", () => {
    render(<RoleEscrowDashboard userRole="hotel" escrows={[escrow()]} />);
    const links = screen.getAllByRole("link", { name: "View escrow booking-1" });
    expect(links[0].getAttribute("href")).toBe("/escrow/apartment-uuid/escrow/escrow-uuid");
  });

  it("falls back to the escrow list when the apartment is unknown", () => {
    const row = escrow({ metadata: { ...escrow().metadata!, apartmentId: undefined } });
    render(<RoleEscrowDashboard userRole="guest" escrows={[row]} />);
    const links = screen.getAllByRole("link", { name: "View escrow booking-1" });
    expect(links[0].getAttribute("href")).toBe("/dashboard/escrow");
  });

  it("gives hosts their quick actions as links", () => {
    render(<RoleEscrowDashboard userRole="hotel" escrows={[]} />);
    const actions = screen.getByRole("navigation", { name: "Quick actions" });
    expect(
      within(actions).getByRole("link", { name: /Add Property/ }).getAttribute("href"),
    ).toBe("/dashboard/apartments/new");
  });

  it("offers a retry when escrows fail to load", () => {
    const onRefresh = vi.fn();
    render(<RoleEscrowDashboard userRole="guest" error="Network down" onRefresh={onRefresh} />);
    expect(screen.getByRole("alert").textContent).toContain("Network down");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("shows a skeleton while loading", () => {
    render(<RoleEscrowDashboard userRole="guest" isLoading />);
    expect(screen.getByRole("status", { name: "Loading escrow dashboard" })).toBeTruthy();
  });
});
