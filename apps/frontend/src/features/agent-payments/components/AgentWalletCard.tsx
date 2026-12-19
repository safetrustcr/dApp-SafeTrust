import Link from "next/link";
import { ExternalLink, Wallet } from "lucide-react";
import { shortAddress } from "../model/format";
import type { AgentWallet } from "../model/types";
import { NetworkChip } from "./NetworkChip";

const EXPLORER_NETWORKS: Record<AgentWallet["network"], string> = {
  "stellar:testnet": "testnet",
  "stellar:pubnet": "public",
};

export function AgentWalletCard({ wallet }: { wallet: AgentWallet }) {
  const accountUrl = `https://stellar.expert/explorer/${EXPLORER_NETWORKS[wallet.network]}/account/${wallet.address}`;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Wallet className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs text-muted-foreground">Assistant wallet</p>
          <p className="font-medium text-foreground">
            {shortAddress(wallet.address)}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <NetworkChip network={wallet.network} />
        <Link
          href={accountUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          View on Stellar Expert
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
