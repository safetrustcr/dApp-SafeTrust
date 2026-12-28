/**
 * @vitest-environment jsdom
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentApproval } from "@/lib/api/agent-approvals";

const mocks = vi.hoisted(() => ({
  getApproval: vi.fn(),
  approveApproval: vi.fn(),
  confirmApproval: vi.fn(),
  declineApproval: vi.fn(),
  signXDR: vi.fn(),
  walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  calls: [] as string[],
}));

vi.mock("@/lib/api/agent-approvals", () => ({
  getApproval: mocks.getApproval,
  approveApproval: mocks.approveApproval,
  confirmApproval: mocks.confirmApproval,
  declineApproval: mocks.declineApproval,
}));

vi.mock("@/components/auth/wallet/hooks/wallet.hook", () => ({
  useWallet: () => ({ address: mocks.walletAddress, signXDR: mocks.signXDR }),
}));

vi.mock("@/lib/firebase", () => ({
  auth: { currentUser: null },
}));

import { ApiClientError } from "@/lib/api/client";

import { useApproveDeposit } from "./use-approve-deposit";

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
  remaining: "150",
  total: "200",
  currency: "USDC",
  expires_at: "2027-01-01T00:00:00.000Z",
  created_at: "2026-12-19T00:00:00.000Z",
  tx_hash: null,
};

async function renderLoaded() {
  const rendered = renderHook(() => useApproveDeposit("approval-1"));
  await waitFor(() => expect(rendered.result.current.phase).toBe("idle"));
  return rendered;
}

describe("useApproveDeposit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.calls.length = 0;
    mocks.walletAddress =
      "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
    mocks.getApproval.mockResolvedValue(PENDING);
    mocks.approveApproval.mockImplementation(async () => {
      mocks.calls.push("build");
      return {
        unsigned_xdr: "UNSIGNED_XDR",
        pending_action_id: "pending-1",
        approval: { ...PENDING, status: "approved" },
      };
    });
    mocks.signXDR.mockImplementation(async () => {
      mocks.calls.push("sign");
      return "SIGNED_XDR";
    });
    mocks.confirmApproval.mockImplementation(async () => {
      mocks.calls.push("confirm");
      return {
        approval: { ...PENDING, status: "used", tx_hash: "tx-1" },
        tx_hash: "tx-1",
        status: "used",
      };
    });
    mocks.declineApproval.mockResolvedValue({ ...PENDING, status: "declined" });
  });

  it("loads the approval on mount", async () => {
    const { result } = await renderLoaded();

    expect(mocks.getApproval).toHaveBeenCalledWith("approval-1");
    expect(result.current.approval).toEqual(PENDING);
    expect(result.current.walletConnected).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it("approves in build -> sign -> confirm order and finishes done", async () => {
    const { result } = await renderLoaded();

    await act(async () => {
      await result.current.approve();
    });

    expect(mocks.calls).toEqual(["build", "sign", "confirm"]);
    expect(mocks.approveApproval).toHaveBeenCalledWith("approval-1");
    expect(mocks.signXDR).toHaveBeenCalledWith("UNSIGNED_XDR");
    expect(mocks.confirmApproval).toHaveBeenCalledWith(
      "approval-1",
      "SIGNED_XDR",
    );
    expect(result.current.phase).toBe("done");
    expect(result.current.approval?.status).toBe("used");
    expect(result.current.txHash).toBe("tx-1");
  });

  it("declines without building or signing", async () => {
    const { result } = await renderLoaded();

    await act(async () => {
      await result.current.decline();
    });

    expect(mocks.declineApproval).toHaveBeenCalledWith("approval-1");
    expect(mocks.approveApproval).not.toHaveBeenCalled();
    expect(mocks.signXDR).not.toHaveBeenCalled();
    expect(result.current.phase).toBe("idle");
    expect(result.current.approval?.status).toBe("declined");
  });

  it("asks to connect a wallet instead of building when none is connected", async () => {
    mocks.walletAddress = "";
    const { result } = await renderLoaded();
    expect(result.current.walletConnected).toBe(false);

    await act(async () => {
      await result.current.approve();
    });

    expect(result.current.phase).toBe("connect-wallet");
    expect(mocks.approveApproval).not.toHaveBeenCalled();
    expect(mocks.signXDR).not.toHaveBeenCalled();
    expect(mocks.confirmApproval).not.toHaveBeenCalled();
  });

  it("surfaces the API detail and does not sign when building fails", async () => {
    mocks.approveApproval.mockRejectedValue(
      new ApiClientError("This approval has expired.", 410, {
        detail: "This approval has expired.",
      }),
    );
    const { result } = await renderLoaded();

    await act(async () => {
      await result.current.approve();
    });

    expect(result.current.phase).toBe("failed");
    expect(result.current.errorMessage).toBe("This approval has expired.");
    expect(mocks.signXDR).not.toHaveBeenCalled();
    expect(mocks.confirmApproval).not.toHaveBeenCalled();
  });

  it("fails without confirming when signing is rejected, then retry succeeds", async () => {
    mocks.signXDR.mockRejectedValueOnce(new Error("User rejected"));
    const { result } = await renderLoaded();

    await act(async () => {
      await result.current.approve();
    });

    expect(result.current.phase).toBe("failed");
    expect(result.current.error).toBeInstanceOf(Error);
    expect(mocks.confirmApproval).not.toHaveBeenCalled();
    // The build already moved the approval to approved; retry must still run.
    expect(result.current.approval?.status).toBe("approved");

    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.phase).toBe("done");
    expect(mocks.confirmApproval).toHaveBeenCalledWith(
      "approval-1",
      "SIGNED_XDR",
    );
  });

  it("reports a load failure and reloads on retry", async () => {
    mocks.getApproval.mockRejectedValueOnce(
      new ApiClientError("Approval not found.", 404, {
        detail: "Approval not found.",
      }),
    );
    const { result } = renderHook(() => useApproveDeposit("approval-1"));
    await waitFor(() => expect(result.current.phase).toBe("failed"));

    expect(result.current.approval).toBeNull();
    expect(result.current.errorMessage).toBe("Approval not found.");

    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.phase).toBe("idle");
    expect(result.current.approval).toEqual(PENDING);
  });

  it("replays confirm with the retained XDR when its response was lost", async () => {
    mocks.confirmApproval.mockRejectedValueOnce(new Error("network lost"));
    const { result } = await renderLoaded();

    await act(async () => {
      await result.current.approve();
    });
    expect(result.current.phase).toBe("failed");
    expect(result.current.approval?.status).toBe("approved");

    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.phase).toBe("done");
    expect(result.current.approval?.status).toBe("used");
    // Built and signed once; only the confirmation was replayed.
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1);
    expect(mocks.signXDR).toHaveBeenCalledTimes(1);
    expect(mocks.confirmApproval).toHaveBeenCalledTimes(2);
    expect(mocks.confirmApproval).toHaveBeenLastCalledWith(
      "approval-1",
      "SIGNED_XDR",
    );
  });

  it("retains the signed XDR when replay is unresolved and approval expired", async () => {
    // First confirm response lost; replay reports the submission still in
    // flight while GET shows the approval expired. Rebuilding would lose
    // the recovery path, so the hook must keep replaying the same XDR.
    mocks.confirmApproval
      .mockRejectedValueOnce(new Error("network lost"))
      .mockRejectedValueOnce(
        new ApiClientError("This deposit is already being submitted.", 409, {
          type: "https://api.safetrust.dev/problems/action-in-flight",
          detail: "This deposit is already being submitted.",
        }),
      );
    const { result } = await renderLoaded();
    mocks.getApproval.mockResolvedValue({ ...PENDING, status: "expired" });

    await act(async () => {
      await result.current.approve();
    });
    expect(result.current.phase).toBe("failed");

    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.phase).toBe("failed");
    expect(result.current.approval?.status).toBe("expired");
    // No rebuild happened on the unresolved replay.
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1);
    expect(mocks.signXDR).toHaveBeenCalledTimes(1);

    // Once settlement resolves, the retained XDR completes confirmation
    // without another build or signature.
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.phase).toBe("done");
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1);
    expect(mocks.signXDR).toHaveBeenCalledTimes(1);
    expect(mocks.confirmApproval).toHaveBeenLastCalledWith(
      "approval-1",
      "SIGNED_XDR",
    );
  });

  it("preserves the XDR when expiry follows an ambiguous submission", async () => {
    // First /confirm outcome unknown (response lost): the deposit may have
    // been submitted. A later expired approval plus APPROVAL_NOT_APPROVED
    // must not turn that into terminal expiry — the retained XDR and
    // recovery hash stay for reconciliation via replay.
    mocks.confirmApproval
      .mockRejectedValueOnce(new Error("network lost"))
      .mockRejectedValueOnce(
        new ApiClientError("This request is expired; approve it before confirming.", 409, {
          type: "https://api.safetrust.dev/problems/approval-not-approved",
          detail: "This request is expired; approve it before confirming.",
          txHash: "hash-1",
        }),
      );
    const { result } = await renderLoaded();
    mocks.getApproval.mockResolvedValue({ ...PENDING, status: "expired" });

    await act(async () => {
      await result.current.approve();
    });
    expect(result.current.phase).toBe("failed");

    await act(async () => {
      await result.current.retry();
    });
    // Not terminal: still failed/retryable, expired state shown, hash kept.
    expect(result.current.phase).toBe("failed");
    expect(result.current.approval?.status).toBe("expired");
    expect(result.current.txHash).toBe("hash-1");
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1);
    expect(mocks.signXDR).toHaveBeenCalledTimes(1);

    // Reconciliation replay with the same XDR settles it, no rebuild.
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.phase).toBe("done");
    expect(mocks.approveApproval).toHaveBeenCalledTimes(1);
    expect(mocks.signXDR).toHaveBeenCalledTimes(1);
    expect(mocks.confirmApproval).toHaveBeenLastCalledWith(
      "approval-1",
      "SIGNED_XDR",
    );
  });

  it("ends terminally when the first confirm finds the approval expired", async () => {
    mocks.confirmApproval.mockRejectedValueOnce(
      new ApiClientError("This request is expired; approve it before confirming.", 409, {
        type: "https://api.safetrust.dev/problems/approval-not-approved",
        detail: "This request is expired; approve it before confirming.",
      }),
    );
    const { result } = await renderLoaded();
    mocks.getApproval.mockResolvedValue({ ...PENDING, status: "expired" });

    await act(async () => {
      await result.current.approve();
    });

    expect(result.current.phase).toBe("idle");
    expect(result.current.approval?.status).toBe("expired");
    expect(result.current.error).toBeNull();
    expect(mocks.confirmApproval).toHaveBeenCalledTimes(1);
  });
});
