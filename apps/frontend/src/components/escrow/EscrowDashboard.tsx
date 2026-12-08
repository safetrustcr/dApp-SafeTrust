"use client";

import { MainWalletSelectionModal } from "@/components/auth/wallet/components/MainWalletSelectionModal";
import { MetaMaskWalletModal } from "@/components/auth/wallet/components/MetaMaskWalletModal";
import { WalletSelectionModal } from "@/components/auth/wallet/components/WalletSelectionModal";
import { PollarLoginButton } from "@/components/auth/pollar/PollarLoginButton";
import { useMultiWallet } from "@/components/auth/wallet/hooks/multi-wallet.hook";
import { Button } from "@/components/ui/button";
import { DashboardGlassCard } from "@/components/dashboard/ui/DashboardGlassCard";
import { useGlobalAuthenticationStore } from "@/core/store/data";
import { useWalletBridge } from "@/lib/wallet/use-wallet-bridge";
import { Wallet } from "lucide-react";
import { RoleEscrowDashboardPage } from "@/app/dashboard/escrow-dashboard/RoleEscrowDashboardPage";

export function EscrowDashboard() {
  const {
    disconnectWallet,
    handleConnect,
    isMainModalOpen,
    isStellarModalOpen,
    isMetaMaskModalOpen,
    closeMainModal,
    closeStellarModal,
    closeMetaMaskModal,
    handleWalletTypeSelected,
    handleStellarWalletSelected,
    handleMetaMaskSelected,
  } = useMultiWallet();
  const { address } = useGlobalAuthenticationStore();
  // Keeps the bridge active so Pollar addresses are committed when selected.
  useWalletBridge();

  return (
    <div className="space-y-4">
      <DashboardGlassCard className="mx-auto w-full max-w-screen-2xl p-4">
        <section aria-label="Wallet" className="flex flex-wrap items-center gap-4">
          <span className="shrink-0 rounded-lg bg-primary/10 p-3 text-primary">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </span>
          {address ? (
            <>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-muted-foreground">Connected wallet</p>
                <p className="break-all font-mono text-sm text-foreground">{address}</p>
              </div>
              <Button variant="outline" size="sm" onClick={disconnectWallet}>
                Disconnect
              </Button>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">No wallet connected</p>
                <p className="text-sm text-muted-foreground">
                  Connect a wallet to sign escrow actions.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={handleConnect}>
                  <Wallet className="mr-2 h-4 w-4" aria-hidden="true" />
                  Connect Wallet
                </Button>
                <div className="w-full max-w-xs">
                  <PollarLoginButton />
                </div>
              </div>
            </>
          )}
        </section>
      </DashboardGlassCard>

      <RoleEscrowDashboardPage />

      <MainWalletSelectionModal
        isOpen={isMainModalOpen}
        onClose={closeMainModal}
        onWalletTypeSelected={handleWalletTypeSelected}
      />
      <WalletSelectionModal
        isOpen={isStellarModalOpen}
        onClose={closeStellarModal}
        onWalletSelected={handleStellarWalletSelected}
      />
      <MetaMaskWalletModal
        isOpen={isMetaMaskModalOpen}
        onClose={closeMetaMaskModal}
        onWalletConnected={handleMetaMaskSelected}
      />
    </div>
  );
}
