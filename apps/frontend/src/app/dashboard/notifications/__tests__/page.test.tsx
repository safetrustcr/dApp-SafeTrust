// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import NotificationsPage from "../page";
import type { NotificationData } from "@/components/dashboard/RoleEscrowDashboard";

const state = vi.hoisted(() => ({
  notifications: [] as NotificationData[],
  loading: false,
  error: null as Error | null,
  refetch: vi.fn(),
}));

vi.mock("@/hooks/use-escrow-notifications", () => ({
  useEscrowNotifications: () => state,
}));
vi.mock("@/components/settings/BrowserNotificationsCard", () => ({
  BrowserNotificationsCard: () => null,
}));

describe("NotificationsPage", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.notifications = [];
    state.loading = false;
    state.error = null;
    state.refetch.mockReset();
  });

  it("lists the live escrow notifications, not placeholders", () => {
    state.notifications = [
      { id: "todo:e1:pending", type: "alert", message: "Fund the deposit: Escrow ST-9", timestamp: "2026-12-01T10:00:00Z", read: false, escrowId: "e1" },
      { id: "tx1", type: "payment", message: "Deposit locked in escrow on Stellar.", timestamp: "2026-11-30T10:00:00Z", read: true },
    ];
    render(<NotificationsPage />);

    expect(screen.getByText("Fund the deposit: Escrow ST-9")).toBeTruthy();
    expect(screen.getByText("Action required")).toBeTruthy();
    expect(screen.getByText("Deposit locked in escrow on Stellar.")).toBeTruthy();
    expect(screen.queryByText(/La Sabana/)).toBeNull();
    expect(screen.getByText("1")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull();
  });

  it("says so when there is nothing to show", () => {
    render(<NotificationsPage />);
    expect(screen.getByText("No notifications yet")).toBeTruthy();
  });

  it("offers a retry when the notifications cannot load", () => {
    state.error = new Error("network");
    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
    expect(screen.queryByText("No notifications yet")).toBeNull();
  });
});
