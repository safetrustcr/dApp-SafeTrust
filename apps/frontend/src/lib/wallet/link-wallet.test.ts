import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/firebase", () => ({ auth: {} }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<object>()), postAuthenticatedApi: post }));

import { ApiClientError } from "@/lib/api/client";
import { linkWallet } from "./link-wallet";

describe("linkWallet", () => {
  const sign = vi.fn();
  beforeEach(() => { post.mockReset(); sign.mockReset(); });

  it("does not ask for a signature when the wallet is already linked", async () => {
    post.mockResolvedValue({});
    await linkWallet("G1", sign);
    expect(sign).not.toHaveBeenCalled();
  });

  it("signs the challenge for a new wallet", async () => {
    post
      .mockRejectedValueOnce(new ApiClientError("Sign", 403, { code: "WALLET_PROOF_REQUIRED" }))
      .mockResolvedValueOnce({ transaction: "xdr", networkPassphrase: "net" })
      .mockResolvedValueOnce({});
    sign.mockResolvedValue("signed");
    await linkWallet("G1", sign, "freighter");
    expect(sign).toHaveBeenCalledWith("xdr", "net");
    expect(post).toHaveBeenLastCalledWith("/api/auth/sync-wallet", expect.objectContaining({ signedChallenge: "signed", provider: "freighter" }));
  });

  it("passes on any other error", async () => {
    post.mockRejectedValue(new ApiClientError("Linked", 409, { code: "WALLET_ALREADY_LINKED" }));
    await expect(linkWallet("G1", sign)).rejects.toThrow("Linked");
    expect(sign).not.toHaveBeenCalled();
  });
});
