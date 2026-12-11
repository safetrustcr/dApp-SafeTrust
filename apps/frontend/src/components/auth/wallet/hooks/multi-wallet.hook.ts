import { useState } from "react";
import { useRouter } from "next/navigation";
import { useGlobalAuthenticationStore } from "@/core/store/data";
import { WalletType } from "../components/MainWalletSelectionModal";
import { useMetaMaskWallet } from "./metamask-wallet.hook";
import { getWalletKit } from "../constants/wallet-kit.constant";
import { ISupportedWallet } from "@creit.tech/stellar-wallets-kit";
import { linkWallet } from "@/lib/wallet/link-wallet";
import { walletsKitSigner } from "@/lib/wallet/signers";

type WalletAuthenticationHandler = (
  address: string,
  walletName: string
) => Promise<void>;

export const useMultiWallet = () => {
  const router = useRouter();
  const { connectWalletStore, disconnectWalletStore } =
    useGlobalAuthenticationStore();

  const metaMaskWallet = useMetaMaskWallet();

  const [error, setError] = useState<string | null>(null);
  const [isMainModalOpen, setIsMainModalOpen] = useState(false);
  const [isStellarModalOpen, setIsStellarModalOpen] = useState(false);
  const [isMetaMaskModalOpen, setIsMetaMaskModalOpen] = useState(false);
  const [selectedWalletType, setSelectedWalletType] =
    useState<WalletType | null>(null);

  const openMainModal = () => {
    setIsMainModalOpen(true);
  };

  const closeMainModal = () => {
    setIsMainModalOpen(false);
    setSelectedWalletType(null);
  };

  const handleWalletTypeSelected = (walletType: WalletType) => {
    setSelectedWalletType(walletType);
    setIsMainModalOpen(false);

    switch (walletType) {
      case "stellar":
        setIsStellarModalOpen(true);
        break;
      case "metamask":
        handleMetaMaskDirectConnection();
        break;
      case "walletconnect":
        break;
    }
  };

  const closeStellarModal = () => {
    setIsStellarModalOpen(false);
    setSelectedWalletType(null);
  };

  const closeMetaMaskModal = () => {
    setIsMetaMaskModalOpen(false);
    setSelectedWalletType(null);
  };

  const handleMetaMaskDirectConnection = async () => {
    try {
      setError(null);

      if (typeof window === "undefined" || window.ethereum == null) {
        setIsMetaMaskModalOpen(true);
        return;
      }

      const walletData = await metaMaskWallet.connectWallet();
      connectWalletStore(walletData.address, "MetaMask");
      setSelectedWalletType(null);
    } catch (error: any) {
      if (
        error.message.includes("User rejected") ||
        error.message.includes("User denied") ||
        error.message.includes("No accounts found") ||
        error.message.includes("MetaMask is not installed")
      ) {
        setIsMetaMaskModalOpen(true);
      } else {
        setError(error.message || `Failed to connect to MetaMask`);
      }
    }
  };

  const handleStellarWalletSelected = async (
    wallet: ISupportedWallet,
    authenticate?: WalletAuthenticationHandler
  ) => {
    try {
      setError(null);

      const kit = getWalletKit();

      kit.setWallet(wallet.id);

      const { address } = await kit.getAddress();
      if (authenticate) {
        await authenticate(address, wallet.name);
      }

      // A payment is only built for an address that is registered to the
      // authenticated SafeTrust account.  Do this at connection time instead
      // of trusting an address sent later by the browser.
      await linkWallet(
        address,
        (xdr, networkPassphrase) => walletsKitSigner.sign(xdr, { address, networkPassphrase }),
        wallet.id,
      );
      connectWalletStore(address, wallet.name, wallet.id);

      setIsStellarModalOpen(false);
      setSelectedWalletType(null);
    } catch (error: unknown) {
      console.error("Error connecting to Stellar wallet:", error);
      setError(
        `Failed to connect to ${wallet.name}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  };

  const handleMetaMaskSelected = async () => {
    try {
      const walletData = await metaMaskWallet.connectWallet();
      connectWalletStore(walletData.address, "MetaMask");
      setIsMetaMaskModalOpen(false);
      setSelectedWalletType(null);
    } catch (error: any) {
      setError(error.message || `Failed to connect to MetaMask`);
    }
  };

  const disconnectWallet = async () => {
    try {
      const kit = getWalletKit();

      disconnectWalletStore();

      if (metaMaskWallet.isConnected) {
        metaMaskWallet.disconnectWallet();
      }

      await kit.disconnect();
      router.push("/");
    } catch (error) {
      console.error("Error disconnecting wallet:", error);
      disconnectWalletStore();
      router.push("/");
    }
  };

  const handleConnect = async () => {
    openMainModal();
  };

  const reset = () => {
    setError(null);
    setIsMainModalOpen(false);
    setIsStellarModalOpen(false);
    setIsMetaMaskModalOpen(false);
    setSelectedWalletType(null);
  };

  return {
    isMainModalOpen,
    isStellarModalOpen,
    isMetaMaskModalOpen,
    selectedWalletType,

    openMainModal,
    closeMainModal,
    handleWalletTypeSelected,
    closeStellarModal,
    closeMetaMaskModal,
    handleStellarWalletSelected,
    handleMetaMaskSelected,
    handleConnect,
    disconnectWallet,
    reset,
    error,
    setError,
    metaMaskWallet,
  };
};
