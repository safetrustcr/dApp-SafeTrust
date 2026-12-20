// @vitest-environment jsdom
import { act, render, screen, cleanup, within } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { SideBar } from "../SideBar";
import type { SessionView } from "@/lib/session/use-session-view";

const mockSession: { current: SessionView } = {
  current: {
    status: "unauthenticated",
    displayName: null,
    avatarUrl: null,
    roles: [],
    activeRole: null,
    walletAddress: null,
  },
};

vi.mock("@/lib/session/use-session-view", () => ({
  useSessionView: () => mockSession.current,
}));

vi.mock("@/components/auth/hooks/auth.hook", () => ({
  useAuthUser: () => ({ user: { uid: "test-user-id" } }),
}));

vi.mock("@/components/messages/UnreadBadge", () => ({
  UnreadBadge: () => null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/escrow",
  useRouter: () => ({ push: vi.fn() }),
}));

describe("SideBar component role-based navigation", () => {
  beforeEach(() => {
    mockSession.current = {
      status: "authenticated",
      displayName: "Test User",
      avatarUrl: null,
      roles: ["guest"],
      activeRole: "guest",
      walletAddress: null,
    };
  });

  afterEach(cleanup);

  it("renders guest items and does not show host-only or admin-only items when activeRole is guest", () => {
    render(<SideBar variant="drawer" isOpen />);

    expect(screen.getByRole("link", { name: /Escrows/ })).toBeDefined();
    expect(screen.getByRole("link", { name: /Rent/ })).toBeDefined();
    expect(screen.getByRole("link", { name: /Guest view/ })).toBeDefined();
    expect(screen.getByRole("link", { name: /Suggestions view/ }).getAttribute("href")).toBe("/suggestions");
    expect(screen.getByRole("link", { name: /Profile/ }).getAttribute("href")).toBe("/dashboard/profile");
    expect(screen.queryByRole("link", { name: /^Hotels/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /New Hotel/ })).toBeNull();

    // Guest should NOT see host items or admin items
    expect(screen.queryByRole("link", { name: /Escrow Dashboard/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /My apartments/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /New Apartment/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Users/ })).toBeNull();
  });

  it("renders host items and hides guest-only view when activeRole is host", () => {
    mockSession.current = {
      status: "authenticated",
      displayName: "Host User",
      avatarUrl: null,
      roles: ["guest", "host"],
      activeRole: "host",
      walletAddress: null,
    };

    render(<SideBar variant="drawer" isOpen />);

    expect(screen.getByRole("link", { name: /Escrow Dashboard/ })).toBeDefined();
    expect(screen.getByRole("link", { name: /My apartments/ })).toBeDefined();
    expect(screen.getByRole("link", { name: /New Apartment/ })).toBeDefined();
    expect(screen.getByRole("link", { name: /^Hotels/ }).getAttribute("href")).toBe("/dashboard/hotels");
    expect(screen.getByRole("link", { name: /New Hotel/ }).getAttribute("href")).toBe("/dashboard/hotels/new");

    // Host should NOT see Guest view or Admin Users
    expect(screen.queryByRole("link", { name: /Guest view/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Users/ })).toBeNull();
  });

  it("renders admin items when activeRole is admin", () => {
    mockSession.current = {
      status: "authenticated",
      displayName: "Admin User",
      avatarUrl: null,
      roles: ["admin"],
      activeRole: "admin",
      walletAddress: null,
    };

    render(<SideBar variant="drawer" isOpen />);

    expect(screen.getByRole("link", { name: /Users/ })).toBeDefined();
    expect(screen.getByRole("link", { name: /Escrow Dashboard/ })).toBeDefined();
  });

  it("shows a focused link's tooltip outside the scrolling rail", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    render(<SideBar variant="permanent" />);

    const link = screen.getByRole("link", { name: "Rent" });
    act(() => link.focus());

    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toBe("Rent");
    const nav = screen.getByRole("navigation", { name: "Dashboard" });
    expect(within(nav).queryByRole("tooltip")).toBeNull();
    // The link keeps its own name, and the tooltip doesn't repeat it.
    expect(link.textContent).toBe("Rent");
    expect(link.hasAttribute("aria-describedby")).toBe(false);
    vi.unstubAllGlobals();
  });
});
