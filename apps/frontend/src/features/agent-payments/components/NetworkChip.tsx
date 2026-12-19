import { cn } from "@/lib/utils";
import type { AgentWallet } from "../model/types";

const NETWORK_LABEL: Record<AgentWallet["network"], string> = {
  "stellar:testnet": "Stellar testnet",
  "stellar:pubnet": "Stellar",
};

export function NetworkChip({
  network,
  className,
}: {
  network: AgentWallet["network"];
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground",
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
      {NETWORK_LABEL[network]}
    </span>
  );
}
