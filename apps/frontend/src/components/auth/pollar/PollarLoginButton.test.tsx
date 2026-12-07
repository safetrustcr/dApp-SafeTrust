// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AuthState } from "@pollar/core";

const pollarState = vi.hoisted(() => ({
  configured: true,
  isAuthenticated: false,
  wallet: null as { address: string } | null,
  login: vi.fn(),
}));

// Stands in for PollarClient's auth state machine; tests move it with `emit`.
const client = vi.hoisted(() => {
  let state: { step: string } & Record<string, unknown> = { step: "idle" };
  const listeners = new Set<(s: typeof state) => void>();
  return {
    getAuthState: () => state,
    onAuthStateChange: (cb: (s: typeof state) => void) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    emit(next: typeof state) {
      state = next;
      listeners.forEach((cb) => cb(next));
    },
    reset() {
      state = { step: "idle" };
      listeners.clear();
    },
    verifyEmailCode: vi.fn(),
    cancelLogin: vi.fn(),
  };
});

const authState = vi.hoisted(() => ({
  user: null as { uid: string } | null,
  loading: false,
}));

vi.mock("@pollar/react", () => ({
  PollarProvider: ({ children }: { children: React.ReactNode }) => children,
  usePollar: () => ({
    isAuthenticated: pollarState.isAuthenticated,
    wallet: pollarState.wallet,
    login: pollarState.login,
    getClient: () => client,
  }),
}));

vi.mock("./PollarProvider", () => ({
  usePollarWallet: () => ({ configured: pollarState.configured }),
}));

vi.mock("@/components/auth/hooks/auth.hook", () => ({
  useAuthUser: () => authState,
}));

import { useGlobalAuthenticationStore } from "@/core/store/data";
import { PollarLoginButton } from "./PollarLoginButton";

describe("PollarLoginButton (#583)", () => {
  beforeEach(() => {
    pollarState.configured = true;
    pollarState.isAuthenticated = false;
    pollarState.wallet = null;
    pollarState.login.mockReset();
    client.reset();
    client.verifyEmailCode.mockReset();
    client.cancelLogin.mockReset();
    authState.user = null;
    authState.loading = false;
    useGlobalAuthenticationStore.setState({ token: null, walletProvider: null });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders nothing when the user has no live Firebase session", () => {
    // Even if a stale token remains in the persisted store, no live Firebase
    // user means Pollar must not be offered.
    useGlobalAuthenticationStore.setState({ token: "stale-token" });

    const { container } = render(<PollarLoginButton />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText(/Continue with Google/i)).toBeNull();
    expect(screen.queryByText(/Create a wallet with Pollar/i)).toBeNull();
  });

  it("renders nothing when Pollar is not configured", () => {
    pollarState.configured = false;
    authState.user = { uid: "firebase-uid-1" };

    const { container } = render(<PollarLoginButton />);
    expect(container.firstChild).toBeNull();
  });

  it('offers "Create a wallet with Pollar" and selects the Pollar provider before login', () => {
    authState.user = { uid: "firebase-uid-1" };

    render(<PollarLoginButton />);
    const button = screen.getByRole("button", { name: /Create a wallet with Pollar/i });
    expect(button).toBeTruthy();
    expect(screen.queryByText(/Continue with Google/i)).toBeNull();

    fireEvent.click(button);
    expect(useGlobalAuthenticationStore.getState().walletProvider).toBe("pollar");
    expect(pollarState.login).toHaveBeenCalledWith({ provider: "google" });
  });

  it("invokes onWalletReady and shows connected state when Pollar wallet is ready", () => {
    authState.user = { uid: "firebase-uid-1" };
    pollarState.isAuthenticated = true;
    pollarState.wallet = { address: "GABCDEF1234567890WXYZ" };
    const onWalletReady = vi.fn();

    render(<PollarLoginButton onWalletReady={onWalletReady} />);
    expect(onWalletReady).toHaveBeenCalledWith("GABCDEF1234567890WXYZ");
    expect(screen.getByText(/Pollar connected/i)).toBeTruthy();
  });

  describe("email OTP (#584)", () => {
    const emit = (state: AuthState) => act(() => client.emit(state as never));

    const sendCodeTo = (address: string) => {
      fireEvent.click(screen.getByText(/Or create with email OTP/i));
      fireEvent.change(screen.getByLabelText("Email"), { target: { value: address } });
      fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    };

    beforeEach(() => {
      authState.user = { uid: "firebase-uid-1" };
    });

    it("send code → enter code → authenticated", () => {
      const onWalletReady = vi.fn();
      const { rerender } = render(<PollarLoginButton onWalletReady={onWalletReady} />);

      sendCodeTo("guest@example.com");
      expect(pollarState.login).toHaveBeenCalledWith({ provider: "email", email: "guest@example.com" });
      expect(useGlobalAuthenticationStore.getState().walletProvider).toBe("pollar");

      emit({ step: "sending_email", email: "guest@example.com" });
      emit({ step: "entering_code", clientSessionId: "cs-1", email: "guest@example.com" });
      expect(screen.getByText("guest@example.com")).toBeTruthy();

      const codeInput = screen.getByLabelText("Verification code");
      const verify = screen.getByRole("button", { name: "Verify" }) as HTMLButtonElement;
      fireEvent.change(codeInput, { target: { value: "12a3" } });
      expect((codeInput as HTMLInputElement).value).toBe("123");
      expect(verify.disabled).toBe(true);

      fireEvent.change(codeInput, { target: { value: "123456" } });
      fireEvent.click(verify);
      expect(client.verifyEmailCode).toHaveBeenCalledWith("123456");

      emit({ step: "verifying_email_code", clientSessionId: "cs-1", email: "guest@example.com" });
      expect((screen.getByLabelText("Verification code") as HTMLInputElement).disabled).toBe(true);

      pollarState.isAuthenticated = true;
      pollarState.wallet = { address: "GEMAILWALLET1234567890" };
      emit({ step: "authenticated", session: {} as never, verified: true });
      rerender(<PollarLoginButton onWalletReady={onWalletReady} />);

      expect(screen.getByText(/Pollar connected/i)).toBeTruthy();
      expect(onWalletReady).toHaveBeenCalledWith("GEMAILWALLET1234567890");
    });

    it("shows a wrong or expired code inline and keeps the code step, with Resend code", () => {
      render(<PollarLoginButton />);
      sendCodeTo("guest@example.com");
      emit({ step: "entering_code", clientSessionId: "cs-1", email: "guest@example.com" });

      fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "000000" } });
      fireEvent.click(screen.getByRole("button", { name: "Verify" }));
      emit({
        step: "error",
        previousStep: "verifying_email_code",
        message: "Invalid code — try again",
        errorCode: "EMAIL_CODE_INVALID",
        clientSessionId: "cs-1",
        email: "guest@example.com",
      });
      expect(screen.getByRole("alert").textContent).toBe("Invalid code — try again");
      expect(screen.getByLabelText("Verification code")).toBeTruthy();

      emit({
        step: "error",
        previousStep: "verifying_email_code",
        message: "Code expired — request a new one",
        errorCode: "EMAIL_CODE_EXPIRED",
        clientSessionId: "cs-1",
        email: "guest@example.com",
      });
      pollarState.login.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Resend code" }));
      expect(pollarState.login).toHaveBeenCalledWith({ provider: "email", email: "guest@example.com" });
      expect((screen.getByLabelText("Verification code") as HTMLInputElement).value).toBe("");
    });

    it("shows a failed send inline on the email step", () => {
      render(<PollarLoginButton />);
      sendCodeTo("guest@example.com");
      emit({
        step: "error",
        previousStep: "sending_email",
        message: "Failed to send code",
        errorCode: "EMAIL_SEND_FAILED",
      });
      expect(screen.getByRole("alert").textContent).toBe("Failed to send code");
      expect(screen.queryByLabelText("Verification code")).toBeNull();
      expect(screen.getByLabelText("Email")).toBeTruthy();
    });

    it("cancels the email session to use a different address", () => {
      render(<PollarLoginButton />);
      sendCodeTo("guest@example.com");
      emit({ step: "entering_code", clientSessionId: "cs-1", email: "guest@example.com" });
      fireEvent.click(screen.getByRole("button", { name: "Use a different email" }));
      expect(client.cancelLogin).toHaveBeenCalled();
      emit({ step: "idle" }); // what cancelLogin() sets
      expect(screen.queryByLabelText("Verification code")).toBeNull();
      expect(screen.getByLabelText("Email")).toBeTruthy();
    });
  });
});
