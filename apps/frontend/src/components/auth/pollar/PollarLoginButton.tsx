"use client";

import { useEffect, useState } from "react";
import { usePollar } from "@pollar/react";
import type { AuthState } from "@pollar/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePollarWallet } from "./PollarProvider";
import { useAuthUser } from "@/components/auth/hooks/auth.hook";
import { useGlobalAuthenticationStore } from "@/core/store/data";
import { GoogleIcon } from "@/components/auth/ui/GoogleIcon";
import { Loader2, Mail } from "lucide-react";

const CODE_LENGTH = 6;

// Errors from the code step that leave the email session open, so the user can
// retype the code or ask for a new one.
const RETRYABLE_CODE_ERRORS = new Set(["EMAIL_CODE_INVALID", "EMAIL_CODE_EXPIRED", "EMAIL_VERIFY_FAILED"]);

const isCodeStep = (state: AuthState) =>
  state.step === "entering_code" ||
  state.step === "verifying_email_code" ||
  (state.step === "error" && RETRYABLE_CODE_ERRORS.has(state.errorCode));

/** Mirrors the Pollar client's auth state machine (email OTP: entering_code → verifying_email_code → authenticated). */
function usePollarAuthState(): AuthState {
  const { getClient } = usePollar();
  const [state, setState] = useState<AuthState>(() => getClient().getAuthState());
  useEffect(() => getClient().onAuthStateChange(setState), [getClient]);
  return state;
}

type PollarLoginButtonProps = {
  onWalletReady?: (address: string) => void;
};

/**
 * Wallet-only Pollar onboarding button (#583).
 * Only rendered while the user has an active Firebase session so that
 * `auth.currentUser` and a fresh ID token are available when
 * `usePollarWalletSync` calls `/api/auth/activate-wallet`.
 */
export function PollarLoginButton({ onWalletReady }: PollarLoginButtonProps) {
  const { configured } = usePollarWallet();
  const { user } = useAuthUser();
  if (!configured || !user) {
    return null;
  }

  return <PollarLoginButtonInner onWalletReady={onWalletReady} />;
}

function PollarLoginButtonInner({ onWalletReady }: PollarLoginButtonProps) {
  const { isAuthenticated, wallet, login, getClient } = usePollar();
  const authState = usePollarAuthState();
  const selectWalletProvider = useGlobalAuthenticationStore((state) => state.selectWalletProvider);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [showEmailInput, setShowEmailInput] = useState(false);

  useEffect(() => {
    if (isAuthenticated && wallet?.address) {
      onWalletReady?.(wallet.address);
    }
  }, [isAuthenticated, wallet?.address, onWalletReady]);

  if (isAuthenticated && wallet?.address) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50/70 p-3 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-200 dark:bg-emerald-800 text-emerald-800 dark:text-emerald-100 font-bold">
          ✓
        </span>
        <span className="truncate">
          Pollar connected — {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
        </span>
      </div>
    );
  }

  const step = authState.step;
  const isBusy =
    step === "creating_session" ||
    step === "sending_email" ||
    step === "opening_oauth" ||
    step === "verifying_email_code" ||
    step === "authenticating";
  const errorMessage = authState.step === "error" ? authState.message : null;
  const codeStep = isCodeStep(authState);

  // Select Pollar in the store before SDK login so useWalletBridge can
  // commit the asynchronously provisioned address once it arrives.
  const loginWithGoogle = () => {
    selectWalletProvider("pollar");
    login({ provider: "google" });
  };

  // Step 1 (also "Resend code"): opens a new email session and sends a fresh code.
  const sendCode = () => {
    selectWalletProvider("pollar");
    setCode("");
    login({ provider: "email", email: email.trim() });
  };

  // Step 2: verify the OTP. The SDK authenticates and provisions the wallet on success.
  const verifyCode = () => {
    getClient().verifyEmailCode(code);
  };

  const changeEmail = () => {
    getClient().cancelLogin();
    setCode("");
  };

  const codeEmail = authState.step === "entering_code" || authState.step === "verifying_email_code" ? authState.email : email;

  return (
    <div className="flex w-full flex-col gap-2.5">
      <Button
        type="button"
        variant="outline"
        className="h-10 w-full rounded-xl border-zinc-200 bg-white font-medium text-zinc-800 shadow-sm transition-all hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        disabled={isBusy}
        onClick={loginWithGoogle}
      >
        {step === "opening_oauth" ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <GoogleIcon className="mr-2 h-4 w-4" />
        )}
        <span>Create a wallet with Pollar</span>
      </Button>

      {codeStep ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.length === CODE_LENGTH && !isBusy) verifyCode();
          }}
        >
          <p className="text-xs text-muted-foreground">
            Enter the {CODE_LENGTH}-digit code sent to <span className="font-medium text-foreground">{codeEmail}</span>.
          </p>
          <div className="flex gap-2">
            <Input
              aria-label="Verification code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              maxLength={CODE_LENGTH}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
              disabled={isBusy}
              className="h-10 rounded-xl bg-muted/50 tracking-[0.4em] dark:bg-zinc-800/80"
              autoFocus
            />
            <Button
              type="submit"
              variant="secondary"
              className="h-10 rounded-xl px-4 font-medium"
              disabled={isBusy || code.length !== CODE_LENGTH}
            >
              {step === "verifying_email_code" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
            </Button>
          </div>
          {errorMessage && (
            <p role="alert" className="text-xs text-destructive">
              {errorMessage}
            </p>
          )}
          <div className="flex justify-between text-xs text-muted-foreground">
            <button type="button" className="hover:text-foreground" onClick={sendCode} disabled={isBusy}>
              Resend code
            </button>
            <button type="button" className="hover:text-foreground" onClick={changeEmail} disabled={isBusy}>
              Use a different email
            </button>
          </div>
        </form>
      ) : showEmailInput ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (email.trim() && !isBusy) sendCode();
          }}
        >
          <div className="flex gap-2">
            <Input
              type="email"
              aria-label="Email"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isBusy}
              className="h-10 rounded-xl bg-muted/50 dark:bg-zinc-800/80"
            />
            <Button
              type="submit"
              variant="secondary"
              className="h-10 rounded-xl px-4 font-medium"
              disabled={isBusy || !email.trim()}
            >
              {step === "sending_email" || step === "creating_session" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send code"}
            </Button>
          </div>
          {errorMessage && (
            <p role="alert" className="text-xs text-destructive">
              {errorMessage}
            </p>
          )}
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setShowEmailInput(true)}
          className="flex items-center justify-center gap-1.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <Mail className="h-3 w-3" />
          <span>Or create with email OTP</span>
        </button>
      )}
    </div>
  );
}
