// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";

const ADDRESS = "GPOLLARWALLETAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

const state = vi.hoisted(() => ({
  pollar: { address: null as string | null, pollarAccessToken: null as string | null },
  user: null as null | { uid: string; getIdToken: () => Promise<string> },
}));

vi.mock("./PollarProvider", () => ({
  usePollarWallet: () => state.pollar,
}));
vi.mock("@/components/auth/hooks/auth.hook", () => ({
  useAuthUser: () => ({ user: state.user, loading: false }),
}));

import { usePollarWalletSync } from "./usePollarWalletSync";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("fetch", fetchMock);
  state.pollar = { address: null, pollarAccessToken: null };
  state.user = { uid: "guest-1", getIdToken: async () => "firebase-id-token" };
});

afterEach(cleanup);

describe("usePollarWalletSync", () => {
  it("waits for Pollar's verified session token before syncing", async () => {
    state.pollar = { address: ADDRESS, pollarAccessToken: null };
    const { rerender } = renderHook(() => usePollarWalletSync());
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();

    state.pollar = { address: ADDRESS, pollarAccessToken: "pollar-token" };
    rerender();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/auth\/activate-wallet$/);
    expect(init.headers.Authorization).toBe("Bearer firebase-id-token");
    expect(JSON.parse(init.body)).toEqual({
      address: ADDRESS,
      pollarAccessToken: "pollar-token",
    });
  });

  it("syncs each user and address once, even if the token rotates", async () => {
    state.pollar = { address: ADDRESS, pollarAccessToken: "pollar-token" };
    const { rerender } = renderHook(() => usePollarWalletSync());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    state.pollar = { address: ADDRESS, pollarAccessToken: "rotated-token" };
    rerender();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("retries with a token that arrived while a failed request was pending", async () => {
    let answer!: (response: { ok: boolean; status: number }) => void;
    fetchMock.mockImplementationOnce(
      () => new Promise((resolve) => { answer = resolve; }),
    );
    state.pollar = { address: ADDRESS, pollarAccessToken: "expired-token" };
    const { rerender } = renderHook(() => usePollarWalletSync());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    state.pollar = { address: ADDRESS, pollarAccessToken: "fresh-token" };
    rerender();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledOnce(); // one request at a time

    answer({ ok: false, status: 401 });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).pollarAccessToken).toBe("fresh-token");
  });

  it("does not retry a failure when nothing changed", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502 });
    state.pollar = { address: ADDRESS, pollarAccessToken: "pollar-token" };
    renderHook(() => usePollarWalletSync());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("syncs again for the next Firebase user on the same device", async () => {
    state.pollar = { address: ADDRESS, pollarAccessToken: "pollar-token" };
    const { rerender } = renderHook(() => usePollarWalletSync());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    state.user = { uid: "guest-2", getIdToken: async () => "other-id-token" };
    rerender();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("does nothing without a Firebase session", async () => {
    state.user = null;
    state.pollar = { address: ADDRESS, pollarAccessToken: "pollar-token" };
    renderHook(() => usePollarWalletSync());
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
