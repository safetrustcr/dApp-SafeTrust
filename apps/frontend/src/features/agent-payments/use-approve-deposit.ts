"use client";

/**
 * Guest-signed deposit approval: load an agent's approval request, then
 * approve() builds the unsigned deposit XDR via the API, has the guest sign
 * it with their own wallet, and confirms with the signed XDR. The guest's
 * key never leaves their wallet — the API only ever sees the signed result.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { useWallet } from "@/components/auth/wallet/hooks/wallet.hook";
import {
  approveApproval,
  confirmApproval,
  declineApproval,
  getApproval,
  type AgentApproval,
} from "@/lib/api/agent-approvals";
import { ApiClientError } from "@/lib/api/client";

export type ApproveDepositPhase =
  | "idle"
  | "loading"
  | "building"
  | "signing"
  | "submitting"
  | "done"
  | "failed"
  | "connect-wallet";

export type ApproveDepositAction = "approve" | "decline" | "load";

export type UseApproveDepositResult = {
  approval: AgentApproval | null;
  phase: ApproveDepositPhase;
  /** Action in flight, last completed, or last failed — so the UI can label the phase. */
  pendingAction: ApproveDepositAction | null;
  /** Raw error of the last failed attempt, for WalletSigningStatus. */
  error: unknown;
  /**
   * Server-provided detail (problem+json) or a plain fallback for load /
   * decline failures. Null for wallet-signing failures, which
   * WalletSigningStatus already describes in plain language.
   */
  errorMessage: string | null;
  txHash: string | null;
  walletAddress: string;
  walletConnected: boolean;
  approve: () => Promise<void>;
  decline: () => Promise<void>;
  /** Repeats the last failed action (load, approve or decline). */
  retry: () => Promise<void>;
  reload: () => Promise<void>;
};

function serverDetail(error: unknown): string | null {
  return error instanceof ApiClientError ? error.message : null;
}

/**
 * Confirm failures after which rebuilding is safe: the signed transaction
 * definitively did not (and will not) settle. Anything else — in-flight,
 * escrow-sync, network, unknown — leaves settlement unresolved, so the
 * signed XDR must be retained for replay instead of discarded. The API
 * encodes its error code in the problem `type` slug.
 */
const REBUILDABLE_CONFIRM_FAILURES = new Set([
  "transaction-failed",
  "transaction-expired",
  "hash-mismatch",
  "invalid-xdr",
  "missing-signature",
]);

function confirmFailureSlug(error: unknown): string | null {
  if (!(error instanceof ApiClientError)) return null;
  const payload = error.payload;
  if (!payload || typeof payload !== "object" || !("type" in payload)) {
    return null;
  }
  const type = (payload as { type?: unknown }).type;
  return typeof type === "string" ? (type.split("/").pop() ?? null) : null;
}

function confirmFailurePermitsRebuild(error: unknown): boolean {
  const slug = confirmFailureSlug(error);
  return slug !== null && REBUILDABLE_CONFIRM_FAILURES.has(slug);
}

/** Recovery hash the API attaches to ambiguous submit failures, if any. */
function confirmFailureTxHash(error: unknown): string | null {
  if (!(error instanceof ApiClientError)) return null;
  const payload = error.payload;
  if (!payload || typeof payload !== "object" || !("txHash" in payload)) {
    return null;
  }
  const txHash = (payload as { txHash?: unknown }).txHash;
  return typeof txHash === "string" && txHash.length > 0 ? txHash : null;
}

export function useApproveDeposit(id: string): UseApproveDepositResult {
  // useWallet has no `connected` flag: an empty address means no wallet.
  const { address, signXDR } = useWallet();
  const walletConnected = address.length > 0;

  const [approval, setApproval] = useState<AgentApproval | null>(null);
  const [phase, setPhase] = useState<ApproveDepositPhase>("loading");
  const [pendingAction, setPendingAction] =
    useState<ApproveDepositAction | null>("load");
  const [error, setError] = useState<unknown>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  // Synchronous guard so a double click cannot build/sign twice.
  const inFlightRef = useRef(false);
  const lastFailedActionRef = useRef<ApproveDepositAction | null>(null);
  // Signed XDR from the last attempt: if /confirm succeeded but its response
  // was lost, retry replays /confirm with the same XDR (the server settles
  // or replays it) instead of rebuilding against a now-used approval.
  const signedXdrRef = useRef<string | null>(null);
  // A confirm attempt whose outcome is unknown (response lost, in-flight,
  // escrow-sync, submit-unknown): the deposit may have been submitted even
  // if a later response reports the approval expired. Expiry is only
  // terminal for a genuinely unsubmitted request, so this flag blocks the
  // terminal-expiry branches below until reconciliation resolves it.
  const ambiguousSubmissionRef = useRef(false);

  const fail = useCallback((action: ApproveDepositAction, err: unknown) => {
    lastFailedActionRef.current = action;
    setError(err);
    setErrorMessage(
      serverDetail(err) ??
        (action === "load"
          ? "Could not load this approval request."
          : action === "decline"
            ? "Could not decline this request. Try again."
            : null),
    );
    setPhase("failed");
  }, []);

  const reload = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setPendingAction("load");
    setPhase("loading");
    setError(null);
    setErrorMessage(null);
    try {
      const loaded = await getApproval(id);
      setApproval(loaded);
      setTxHash(loaded.tx_hash);
      lastFailedActionRef.current = null;
      setPhase(loaded.status === "used" ? "done" : "idle");
    } catch (err) {
      fail("load", err);
    } finally {
      inFlightRef.current = false;
    }
  }, [fail, id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Once a wallet connects, the connect prompt has done its job.
  useEffect(() => {
    if (walletConnected) {
      setPhase((current) => (current === "connect-wallet" ? "idle" : current));
    }
  }, [walletConnected]);

  const approve = useCallback(async () => {
    if (inFlightRef.current) return;
    if (
      approval &&
      approval.status !== "pending" &&
      approval.status !== "approved" &&
      // A retained signed XDR may still settle after approval expiry; let
      // the replay below decide instead of blocking it here.
      !signedXdrRef.current
    ) {
      return;
    }
    // Check the wallet before building, so no unsigned transaction is
    // created for a guest who cannot sign it yet.
    if (!walletConnected) {
      setError(null);
      setErrorMessage(null);
      setPhase("connect-wallet");
      return;
    }
    inFlightRef.current = true;
    setPendingAction("approve");
    setError(null);
    setErrorMessage(null);
    try {
      // Retry after an uncertain confirmation: replay /confirm with the
      // retained signed XDR first. If that still fails, reload the approval
      // before rebuilding — it may already be used (paid) or expired.
      if (signedXdrRef.current) {
        setPhase("submitting");
        try {
          const replayed = await confirmApproval(id, signedXdrRef.current);
          setApproval(replayed.approval);
          setTxHash(replayed.tx_hash ?? replayed.approval.tx_hash);
          signedXdrRef.current = null;
          ambiguousSubmissionRef.current = false;
          lastFailedActionRef.current = null;
          setPhase("done");
          return;
        } catch (replayError) {
          const current = await getApproval(id).catch(() => null);
          if (current?.status === "used" || current?.status === "declined") {
            setApproval(current);
            setTxHash(current.tx_hash);
            signedXdrRef.current = null;
            ambiguousSubmissionRef.current = false;
            lastFailedActionRef.current = null;
            setPhase(current.status === "used" ? "done" : "idle");
            return;
          }
          // Genuinely unsubmitted and since expired: the server answers
          // APPROVAL_NOT_APPROVED and no earlier attempt had an unknown
          // outcome, so nothing settled and nothing can settle. End
          // terminally instead of retaining the XDR for a Try again that
          // repeats the same failure. After an ambiguous submission,
          // expiry proves nothing — the deposit may have landed — so the
          // unresolved outcome and signed XDR are preserved below until
          // reconciliation (a replay) establishes the payment result.
          if (
            current?.status === "expired" &&
            confirmFailureSlug(replayError) === "approval-not-approved" &&
            !ambiguousSubmissionRef.current
          ) {
            setApproval(current);
            setTxHash(current.tx_hash);
            signedXdrRef.current = null;
            lastFailedActionRef.current = null;
            setPhase("idle");
            return;
          }
          // `approved`/`expired` do not prove the submitted deposit did not
          // settle — the server settles an already-submitted deposit even
          // after approval expiry. Unless the failure definitively permits
          // rebuilding, keep the signed XDR and surface the error so the
          // next retry replays /confirm instead of rebuilding against a
          // live submitted action.
          if (!confirmFailurePermitsRebuild(replayError)) {
            ambiguousSubmissionRef.current = true;
            const recoveryHash = confirmFailureTxHash(replayError);
            if (recoveryHash) setTxHash(recoveryHash);
            if (current) setApproval(current);
            throw replayError;
          }
          signedXdrRef.current = null;
          ambiguousSubmissionRef.current = false;
        }
      } else if (approval?.status === "approved") {
        const current = await getApproval(id).catch(() => null);
        if (current && current.status !== "pending" && current.status !== "approved") {
          setApproval(current);
          setTxHash(current.tx_hash);
          lastFailedActionRef.current = null;
          setPhase(current.status === "used" ? "done" : "idle");
          return;
        }
      }

      setPhase("building");
      const built = await approveApproval(id);
      setApproval(built.approval);

      setPhase("signing");
      const signedXdr = await signXDR(built.unsigned_xdr);
      signedXdrRef.current = signedXdr;
      ambiguousSubmissionRef.current = false;

      setPhase("submitting");
      const confirmed = await confirmApproval(id, signedXdr);
      signedXdrRef.current = null;
      ambiguousSubmissionRef.current = false;
      setApproval(confirmed.approval);
      setTxHash(confirmed.tx_hash ?? confirmed.approval.tx_hash);
      lastFailedActionRef.current = null;
      setPhase("done");
    } catch (err) {
      // Same terminal expiry on the first /confirm (not just a replay):
      // APPROVAL_NOT_APPROVED plus an expired approval means the signed
      // XDR can never settle — but only when no earlier attempt was
      // ambiguous. After an ambiguous submission the deposit may have
      // landed, so preserve the XDR and recovery hash for reconciliation
      // instead of turning it into terminal expiry.
      if (
        confirmFailureSlug(err) === "approval-not-approved" &&
        !ambiguousSubmissionRef.current
      ) {
        const current = await getApproval(id).catch(() => null);
        if (current?.status === "expired") {
          setApproval(current);
          setTxHash(current.tx_hash);
          signedXdrRef.current = null;
          lastFailedActionRef.current = null;
          setError(null);
          setErrorMessage(null);
          setPhase("idle");
          return;
        }
      }
      if (
        signedXdrRef.current &&
        !confirmFailurePermitsRebuild(err) &&
        confirmFailureSlug(err) !== "approval-not-approved"
      ) {
        // Unknown confirm outcome: the submission may have landed.
        ambiguousSubmissionRef.current = true;
        const recoveryHash = confirmFailureTxHash(err);
        if (recoveryHash) setTxHash(recoveryHash);
      }
      fail("approve", err);
    } finally {
      inFlightRef.current = false;
    }
  }, [approval, fail, id, signXDR, walletConnected]);

  const decline = useCallback(async () => {
    if (inFlightRef.current) return;
    if (approval && approval.status !== "pending") return;
    inFlightRef.current = true;
    setPendingAction("decline");
    setError(null);
    setErrorMessage(null);
    try {
      setPhase("submitting");
      const declined = await declineApproval(id);
      setApproval(declined);
      lastFailedActionRef.current = null;
      setPhase("idle");
    } catch (err) {
      fail("decline", err);
    } finally {
      inFlightRef.current = false;
    }
  }, [approval, fail, id]);

  const retry = useCallback(async () => {
    switch (lastFailedActionRef.current) {
      case "approve":
        return approve();
      case "decline":
        return decline();
      default:
        return reload();
    }
  }, [approve, decline, reload]);

  return {
    approval,
    phase,
    pendingAction,
    error,
    errorMessage,
    txHash,
    walletAddress: address,
    walletConnected,
    approve,
    decline,
    retry,
    reload,
  };
}
