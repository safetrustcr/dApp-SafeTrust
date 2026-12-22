import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEMO_AGENT_ACTIVITY,
  DEMO_AGENT_BUDGET,
  DEMO_AGENT_PAYMENTS,
  DEMO_APPROVAL_ID,
  DEMO_APPROVAL_REQUESTS,
  DEMO_APPROVAL_ROUTE_ID,
  DEMO_EXPIRED_APPROVAL_ID,
  DEMO_SPENDING_LIMITS,
  getDemoApprovalRequest,
} from "./demo";

/** Converts USDC decimal strings to integer units (1e-7) for exact sums. */
const toUnits = (amount: string) => {
  const [whole, fraction = ""] = amount.split(".");
  return Number(whole) * 10_000_000 + Number(fraction.padEnd(7, "0"));
};

describe("agent payments demo scenario", () => {
  it("includes every payment status and both protocols", () => {
    const statuses = new Set(DEMO_AGENT_PAYMENTS.map(({ status }) => status));
    const protocols = new Set(
      DEMO_AGENT_PAYMENTS.map(({ protocol }) => protocol),
    );

    expect(statuses).toEqual(
      new Set(["settled", "pending", "released", "failed"]),
    );
    expect(protocols).toEqual(new Set(["x402", "mpp"]));
  });

  it("only attaches transaction hashes to settled and released payments", () => {
    for (const payment of DEMO_AGENT_PAYMENTS) {
      const hasHash = payment.txHash !== null;
      expect(hasHash).toBe(
        payment.status === "settled" || payment.status === "released",
      );
    }
  });

  it("adds up to the budget spent, excluding failed payments", () => {
    const total = DEMO_AGENT_PAYMENTS.filter(
      ({ status }) => status !== "failed",
    ).reduce((sum, payment) => sum + toUnits(payment.amount), 0);

    expect(total).toBe(toUnits(DEMO_AGENT_BUDGET.spent));
    expect(total).toBe(toUnits("0.12"));
  });

  it("has pending, approved and expired approvals that add up", () => {
    expect(new Set(DEMO_APPROVAL_REQUESTS.map(({ status }) => status))).toEqual(
      new Set(["pending", "approved", "expired"]),
    );

    for (const approval of DEMO_APPROVAL_REQUESTS) {
      expect(toUnits(approval.deposit) + toUnits(approval.remaining)).toBe(
        toUnits(approval.total),
      );
    }

    const pending = DEMO_APPROVAL_REQUESTS.find(
      ({ status }) => status === "pending",
    );
    expect(pending).toMatchObject({
      apartment: { name: "Villa Arenal Vista" },
      deposit: "45.00",
      remaining: "105.00",
      total: "150.00",
      currency: "USDC",
    });
  });

  it("exposes the demo activity and spending limits", () => {
    expect(DEMO_AGENT_ACTIVITY.wallet?.network).toBe("stellar:testnet");
    expect(DEMO_AGENT_ACTIVITY.payments).toBe(DEMO_AGENT_PAYMENTS);
    expect(DEMO_AGENT_ACTIVITY.approvals).toBe(DEMO_APPROVAL_REQUESTS);
    expect(DEMO_AGENT_ACTIVITY.nextCursor).toBeNull();
    expect(DEMO_SPENDING_LIMITS).toEqual({
      maxPerCall: "0.10",
      sessionBudget: "0.15",
      maxDeposit: "200.00",
      currency: "USDC",
    });
  });
});

describe("getDemoApprovalRequest", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves the route the activity screen links to, plus its aliases", () => {
    expect(getDemoApprovalRequest(DEMO_APPROVAL_ROUTE_ID)).toMatchObject({
      id: DEMO_APPROVAL_ID,
      status: "pending",
    });
    expect(getDemoApprovalRequest("issue-653-approval-expired")).toMatchObject({
      id: DEMO_EXPIRED_APPROVAL_ID,
      status: "expired",
    });
    // Deprecated ids the frontend port shipped with stay resolvable.
    expect(getDemoApprovalRequest("approval-817")).toMatchObject({
      id: DEMO_APPROVAL_ID,
    });
  });

  it("returns null for ids it does not own", () => {
    expect(getDemoApprovalRequest("issue-653-approval-nope")).toBeNull();
    expect(getDemoApprovalRequest("__proto__")).toBeNull();
    expect(getDemoApprovalRequest("constructor")).toBeNull();
    expect(getDemoApprovalRequest("toString")).toBeNull();
  });

  it("mints the pending deadline from the clock at lookup time", () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date("2027-03-01T10:00:00Z"));
    expect(getDemoApprovalRequest(DEMO_APPROVAL_ID)?.expiresAt).toBe(
      "2027-03-01T10:15:00.000Z",
    );

    vi.setSystemTime(new Date("2027-03-01T12:30:00Z"));
    expect(getDemoApprovalRequest(DEMO_APPROVAL_ID)?.expiresAt).toBe(
      "2027-03-01T12:45:00.000Z",
    );
  });
});
