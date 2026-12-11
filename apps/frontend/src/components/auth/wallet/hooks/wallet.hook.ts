import {
  ISupportedWallet,
} from "@creit.tech/stellar-wallets-kit";
import { getWalletKit } from "../constants/wallet-kit.constant";
import { useGlobalAuthenticationStore } from "@/core/store/data";
import { useRouter } from "next/navigation";
import { useState, useCallback } from "react";
import { useMultiWallet } from "./multi-wallet.hook";
import { WalletInfo } from "../types/wallet.types";
import { useWalletBridge } from "@/lib/wallet/use-wallet-bridge";
import { usePollarWallet } from "@/components/auth/pollar/PollarProvider";
import { linkWallet } from "@/lib/wallet/link-wallet";
import { walletsKitSigner } from "@/lib/wallet/signers";

export const useWallet = () => {
  const router = useRouter();
  const bridge = useWalletBridge();
  const { connectWalletStore, disconnectWalletStore, address, name } =
    useGlobalAuthenticationStore();
  const { address: pollarAddress } = usePollarWallet();
  const resolvedAddress = address || pollarAddress || "";
  const resolvedName = address ? name : pollarAddress ? "Pollar" : name;
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);

  const multiWallet = useMultiWallet();

  const connectWallet = () => {
    setIsModalOpen(true);
  };

  const handleWalletSelected = async (option: ISupportedWallet) => {
    try {
      const kit = getWalletKit();

      kit.setWallet(option.id);
      const { address } = await kit.getAddress();
      const { name } = option;
      await linkWallet(
        address,
        (xdr, networkPassphrase) => walletsKitSigner.sign(xdr, { address, networkPassphrase }),
        option.id,
      );
      connectWalletStore(address, name, option.id);
      setIsModalOpen(false);
    } catch (error) {
      console.error("Error connecting to wallet:", error);
      setError(`Failed to connect to ${option.name}`);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
  };

  const disconnectWallet = async () => {
    const kit = getWalletKit();

    await kit.disconnect();
    disconnectWalletStore();
    router.push("/");
  };

  const handleConnect = useCallback(async () => {
    try {
      // Show the new multi-wallet modal instead
      setIsModalOpen(true);
    } catch (error) {
      console.error("Error connecting wallet:", error);
    }
  }, [setIsModalOpen]);

  const handleMultiWalletConnect = useCallback(
    async (walletInfo: WalletInfo) => {
      try {
        // Update global store with the connected wallet
        connectWalletStore(walletInfo.address, walletInfo.name);
        setShowWalletModal(false);
      } catch (error) {
        console.error("Error handling multi-wallet connect:", error);
      }
    },
    [connectWalletStore, setShowWalletModal],
  );

  const handleDisconnect = async () => {
    try {
      await disconnectWallet();
      // Also disconnect from multi-wallet if available
      if (multiWallet?.reset) {
        multiWallet.reset();
      }
    } catch (error) {
      console.error("Error disconnecting wallet:", error);
    }
  };

  const signXDR = (unsignedXDR: string, networkPassphrase?: string): Promise<string> =>
    bridge.sign(unsignedXDR, networkPassphrase);

  return {
    getKit: getWalletKit,
    connectWallet,
    disconnectWallet,
    handleConnect,
    handleDisconnect,
    signXDR,
    address: resolvedAddress,
    name: resolvedName,
    error,
    isModalOpen,
    handleWalletSelected,
    closeModal,
    showWalletModal,
    setShowWalletModal,
    handleMultiWalletConnect,
    multiWallet,
    connectStellarWallet: connectWallet, // Alias for clarity
  };
};
