/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentApproval } from "@/lib/api/agent-approvals";

import {
  ApprovalCard,
  type GuestSignedApprovalCardProps,
} from "./ApprovalCard";

vi.mock("@/lib/firebase", () => ({
  auth: { currentUser: null },
}));

beforeEach(() => {
  // Pin the clock before the fixture's 2027-01-01 expiry so the expiry
  // assertion does not start failing once that date passes.
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-19T00:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PENDING: AgentApproval = {
  id: "approval-1",
  status: "pending",
  reservation_id: "reservation-1",
  apartment: {
    id: "apartment-1",
    name: "Sunny Loft",
    location: "Lagos",
    image_url: null,
  },
  check_in: "2027-01-10",
  check_out: "2027-01-12",
  deposit: "50",
  remaining: 150,
  total: "200",
  currency: "USDC",
  expires_at: "2027-01-01T00:00:00.000Z",
  created_at: "2026-12-19T00:00:00.000Z",
  tx_hash: null,
};

function renderCard(overrides: Partial<GuestSignedApprovalCardProps> = {}) {
  const props: GuestSignedApprovalCardProps = {
    approval: PENDING,
    phase: "idle",
    walletConnected: true,
    walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    onApprove: vi.fn(),
    onDecline: vi.fn(),
    onRetry: vi.fn(),
    onConnectWallet: vi.fn(),
    ...overrides,
  };
  render(<ApprovalCard {...props} />);
  return props;
}

describe("ApprovalCard", () => {
  it("shows the apartment, amounts and expiry with approve/decline actions", async () => {
    const props = renderCard();

    expect(screen.getByText("Sunny Loft")).toBeTruthy();
    expect(screen.getByText("50.00 USDC")).toBeTruthy();
    expect(screen.getByText("150.00 USDC")).toBeTruthy();
    expect(screen.getByText("200.00 USDC")).toBeTruthy();
    expect(screen.getByText(/Expires/)).toBeTruthy();
    expect(screen.getByText("Pending your approval")).toBeTruthy();

    await userEvent.click(
      screen.getByRole("button", { name: "Approve — sign with your wallet" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(props.onApprove).toHaveBeenCalledTimes(1);
    expect(props.onDecline).toHaveBeenCalledTimes(1);
  });

  it("prompts to connect a wallet when none is connected", async () => {
    const props = renderCard({
      phase: "connect-wallet",
      walletConnected: false,
      walletAddress: "",
    });

    expect(
      screen.getByText("Connect your Stellar wallet to sign this deposit."),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "Connect wallet" }),
    );
    expect(props.onConnectWallet).toHaveBeenCalledTimes(1);
  });

  it("maps the signing phase onto WalletSigningStatus", () => {
    renderCard({ phase: "signing", pendingAction: "approve" });

    expect(screen.getByRole("status").textContent).toContain(
      "Approving deposit: Confirm in your wallet",
    );
    expect(
      (
        screen.getByRole("button", {
          name: "Approve — sign with your wallet",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("hides the actions once the deposit is paid", () => {
    renderCard({
      approval: { ...PENDING, status: "used", tx_hash: "a".repeat(64) },
      phase: "done",
      pendingAction: "approve",
      txHash: "a".repeat(64),
    });

    expect(screen.getByText("Deposit paid")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });
});
