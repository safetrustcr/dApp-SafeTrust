import { describe, expect, it } from "vitest";
import {
  buildEscrowNotifications,
  pendingActionNotifications,
  transactionNotifications,
  type EscrowActionSource,
  type EscrowTransactionEvent,
  type NotificationViewer,
} from "./escrow-notifications";

const GUEST = "GGUEST";
const HOST = "GHOST";

const escrow = (status: string, overrides: Partial<EscrowActionSource> = {}): EscrowActionSource => ({
  id: "escrow-1",
  engagement_id: "rental:apt-1:guest-uid",
  contract_id: "CCONTRACT",
  status,
  sender_address: GUEST,
  receiver_address: HOST,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-02T10:00:00.000Z",
  apartment: { name: "Sea View" },
  ...overrides,
});

const viewer = (wallets: string[], isAdmin = false): NotificationViewer => ({
  walletAddresses: new Set(wallets),
  isAdmin,
});

const event = (action: string, overrides: Partial<EscrowTransactionEvent> = {}): EscrowTransactionEvent => ({
  id: `tx-${action}`,
  engagement_id: "rental:apt-1:guest-uid",
  contract_id: "CCONTRACT",
  action,
  tx_hash: "abc",
  created_at: "2026-12-03T10:00:00.000Z",
  ...overrides,
});

const tasks = (escrows: EscrowActionSource[], v: NotificationViewer, events: EscrowTransactionEvent[] = []) =>
  pendingActionNotifications(escrows, v, events).map((n) => n.message.split(":")[0]);

describe("escrow notifications", () => {
  it("returns nothing for a user with no escrows and no transactions", () => {
    expect(buildEscrowNotifications([], [], viewer([GUEST]))).toEqual([]);
  });

  it.each([
    ["pending_signature", "Sign the escrow transaction in your wallet"],
    ["created", "Fund this escrow"],
    ["milestone_approved", "Release the deposit"],
  ])("asks the guest to act on a %s escrow", (status, task) => {
    expect(tasks([escrow(status)], viewer([GUEST]))).toEqual([task]);
  });

  it("asks the host to mark a funded stay completed, and nothing of the guest", () => {
    expect(tasks([escrow("funded")], viewer([HOST]))).toEqual(["Mark the stay as completed"]);
    expect(tasks([escrow("funded")], viewer([GUEST]))).toEqual([]);
  });

  it("after the host marks the stay completed, asks the guest to approve and the host nothing", () => {
    const events = [event("mark_milestone_completed")];
    expect(tasks([escrow("funded")], viewer([GUEST]), events)).toEqual(["Approve the completed stay"]);
    expect(tasks([escrow("funded")], viewer([HOST]), events)).toEqual([]);
  });

  it("matches a completed stay by contract id when the audit row has no engagement id", () => {
    const events = [event("reconciler_mark_milestone_completed", { engagement_id: null })];
    expect(tasks([escrow("funded")], viewer([GUEST]), events)).toEqual(["Approve the completed stay"]);
  });

  it("asks only an admin to resolve a dispute", () => {
    expect(tasks([escrow("disputed")], viewer([GUEST]))).toEqual([]);
    expect(tasks([escrow("disputed")], viewer([], true))).toEqual(["Resolve the dispute"]);
  });

  it("asks nothing of a user whose wallets are on neither side", () => {
    expect(tasks([escrow("created")], viewer(["GSOMEONE"]))).toEqual([]);
  });

  it("asks nothing once the escrow is completed or resolved", () => {
    expect(tasks([escrow("completed"), escrow("resolved")], viewer([GUEST, HOST], true))).toEqual([]);
  });

  it("turns lifecycle transactions into notifications linked to the escrow", () => {
    const [funded] = transactionNotifications(
      [event("fund")],
      new Map([["rental:apt-1:guest-uid", "escrow-1"]]),
    );
    expect(funded).toMatchObject({
      id: "tx:tx-fund",
      type: "payment",
      timestamp: "2026-12-03T10:00:00.000Z",
      read: false,
      escrowId: "escrow-1",
    });
    expect(funded.message).toContain("rental:apt-1:guest-uid");
  });

  it("skips transaction actions it does not know", () => {
    expect(transactionNotifications([event("something_new")])).toEqual([]);
  });

  it("orders pending actions and events newest first", () => {
    const list = buildEscrowNotifications(
      [escrow("created")],
      [event("initialize", { created_at: "2026-12-01T10:00:00.000Z" })],
      viewer([GUEST]),
    );
    expect(list.map((n) => n.id)).toEqual(["todo:escrow-1:created", "tx:tx-initialize"]);
  });
});
