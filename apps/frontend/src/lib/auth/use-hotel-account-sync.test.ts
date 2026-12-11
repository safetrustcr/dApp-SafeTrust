// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/firebase", () => ({ auth: {} }));
vi.mock("@/lib/api/client", () => ({ postAuthenticatedApi: post }));

import { syncHotelAccount } from "./use-hotel-account-sync";

const user = (roles: string[]) => ({
  uid: "u",
  getIdToken: vi.fn(),
  getIdTokenResult: vi.fn().mockResolvedValue({ claims: { "https://hasura.io/jwt/claims": { "x-hasura-allowed-roles": roles } } }),
}) as any;

describe("syncHotelAccount", () => {
  beforeEach(() => { post.mockReset(); sessionStorage.clear(); });

  it("runs once per session", async () => {
    post.mockResolvedValue({ role: "GUEST" });
    await syncHotelAccount(user([]));
    await syncHotelAccount(user([]));
    expect(post).toHaveBeenCalledOnce();
  });

  it("refreshes the token only when it lacks the hotel role", async () => {
    post.mockResolvedValue({ role: "MANAGER" });
    const stale = user(["guest"]);
    await syncHotelAccount(stale);
    expect(stale.getIdToken).toHaveBeenCalledWith(true);

    sessionStorage.clear();
    const current = user(["guest", "hotel_manager"]);
    await syncHotelAccount(current);
    expect(current.getIdToken).not.toHaveBeenCalled();
  });

  it("retries later after a failure or an unfinished registration", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    post.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ role: null }).mockResolvedValueOnce({ role: "GUEST" });
    for (let i = 0; i < 3; i++) await syncHotelAccount(user([]));
    expect(post).toHaveBeenCalledTimes(3);
  });
});
