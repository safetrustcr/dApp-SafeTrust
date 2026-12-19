"use client";

import { use } from "react";

import { MainWalletSelectionModal } from "@/components/auth/wallet/components/MainWalletSelectionModal";
import { WalletSelectionModal } from "@/components/auth/wallet/components/WalletSelectionModal";
import { useMultiWallet } from "@/components/auth/wallet/hooks/multi-wallet.hook";
import { Button } from "@/components/ui/button";
import { ApprovalCard } from "@/features/agent-payments/components/ApprovalCard";
import { useApproveDeposit } from "@/features/agent-payments/use-approve-deposit";

export default function AgentApprovalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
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
  const {
    handleConnect,
    isMainModalOpen,
    isStellarModalOpen,
    closeMainModal,
    closeStellarModal,
    handleWalletTypeSelected,
    handleStellarWalletSelected,
  } = useMultiWallet();

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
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

      <MainWalletSelectionModal
        isOpen={isMainModalOpen}
        onClose={closeMainModal}
        onWalletTypeSelected={handleWalletTypeSelected}
        stellarOnly
      />
      <WalletSelectionModal
        isOpen={isStellarModalOpen}
        onClose={closeStellarModal}
        onWalletSelected={handleStellarWalletSelected}
      />
    </main>
  );
}
