"use client";

import { MainWalletSelectionModal } from "@/components/auth/wallet/components/MainWalletSelectionModal";
import { useMultiWallet } from "@/components/auth/wallet/hooks/multi-wallet.hook";
import { Button } from "@/components/ui/button";
import { ApprovalCard } from "@/features/agent-payments/components/ApprovalCard";
import { useApproveDeposit } from "@/features/agent-payments/use-approve-deposit";

/**
 * Live guest-signed approval flow (#652/#655): loads the approval from the
 * API and lets the guest sign the deposit with their own wallet. Demo
 * fixture ids are handled by the route before this view is rendered.
 */
export function GuestSignedApprovalView({ id }: { id: string }) {
  const {
    approval,
    phase,
    pendingAction,
    error,
    errorMessage,
    txHash,
    walletAddress,
    walletConnected,
    approve,
    decline,
    retry,
  } = useApproveDeposit(id);
  const { handleConnect, isMainModalOpen, closeMainModal } = useMultiWallet();

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Deposit approval</h1>

      {phase === "loading" && !approval && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading approval request…
        </p>
      )}

      {phase === "failed" && !approval && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            {errorMessage ?? "Could not load this approval request."}
          </p>
          <Button type="button" variant="outline" onClick={() => void retry()}>
            Try again
          </Button>
        </div>
      )}

      {approval && (
        <ApprovalCard
          approval={approval}
          phase={phase}
          pendingAction={pendingAction}
          error={error}
          errorMessage={errorMessage}
          txHash={txHash}
          walletConnected={walletConnected}
          walletAddress={walletAddress}
          onApprove={() => void approve()}
          onDecline={() => void decline()}
          onRetry={() => void retry()}
          onConnectWallet={handleConnect}
        />
      )}

      {/* The modal connects the selected provider itself and closes; no
          family-selection callback, or a second wallet chooser would open
          right after a successful connection. */}
      <MainWalletSelectionModal
        isOpen={isMainModalOpen}
        onClose={closeMainModal}
        stellarOnly
      />
    </>
  );
}
