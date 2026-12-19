"use client";

import { WalletSigningStatus } from "@/components/escrow/WalletSigningStatus";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Image } from "@/components/ui/image";
import type {
  AgentApproval,
  AgentApprovalAmount,
  AgentApprovalStatus,
} from "@/lib/api/agent-approvals";
import { truncateStellarAddress } from "@/lib/utils";

import type {
  ApproveDepositAction,
  ApproveDepositPhase,
} from "../use-approve-deposit";

export type ApprovalCardProps = {
  approval: AgentApproval;
  phase: ApproveDepositPhase;
  pendingAction?: ApproveDepositAction | null;
  error?: unknown;
  errorMessage?: string | null;
  txHash?: string | null;
  walletConnected: boolean;
  walletAddress?: string;
  onApprove: () => void;
  onDecline: () => void;
  onRetry: () => void;
  onConnectWallet: () => void;
};

const STATUS_LABELS: Record<AgentApprovalStatus, string> = {
  pending: "Pending your approval",
  approved: "Approved — awaiting signature",
  declined: "Declined",
  expired: "Expired",
  used: "Deposit paid",
};

const STATUS_MESSAGES: Partial<Record<AgentApprovalStatus, string>> = {
  approved:
    "You approved this request. If signing did not finish, try again to sign the deposit with your wallet.",
  declined: "You declined this request. No deposit was paid.",
  expired: "This request has expired. Ask the agent to send a new one.",
  used: "The deposit was signed with your wallet and paid.",
};

function formatAmount(amount: AgentApprovalAmount, currency: string): string {
  const value = typeof amount === "number" ? amount : Number(amount);
  const formatted = Number.isFinite(value)
    ? value.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 7,
      })
    : String(amount);
  return `${formatted} ${currency}`;
}

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    // Date-only values parse as UTC midnight; keep them on the intended day.
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : undefined,
  });
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ApprovalCard({
  approval,
  phase,
  pendingAction = null,
  error = null,
  errorMessage = null,
  txHash = null,
  walletConnected,
  walletAddress = "",
  onApprove,
  onDecline,
  onRetry,
  onConnectWallet,
}: ApprovalCardProps) {
  const { apartment, currency, status } = approval;
  const busy =
    phase === "building" || phase === "signing" || phase === "submitting";
  const isPending = status === "pending";
  const needsWallet = !walletConnected && (isPending || status === "approved");
  const expiryPassed =
    isPending && new Date(approval.expires_at).getTime() < Date.now();
  const checkIn = formatDate(approval.check_in);
  const checkOut = formatDate(approval.check_out);
  const shownTxHash = txHash ?? approval.tx_hash;

  // WalletSigningStatus speaks the escrow-action phases; loading and
  // connect-wallet have their own UI below, and a decline is not a signing.
  const signingPhase =
    phase === "building" ||
    phase === "signing" ||
    phase === "done" ||
    (phase === "submitting" && pendingAction === "approve") ||
    (phase === "failed" && pendingAction === "approve")
      ? phase
      : "idle";

  const amounts: Array<{ label: string; value: AgentApprovalAmount; strong?: boolean }> = [
    { label: "Deposit to sign for now", value: approval.deposit, strong: true },
    { label: "Remaining after deposit", value: approval.remaining },
    { label: "Total", value: approval.total },
  ];

  return (
    <Card className="mx-auto w-full max-w-xl">
      {apartment?.image_url && (
        <div className="relative h-48 w-full overflow-hidden rounded-t-lg">
          <Image
            src={apartment.image_url}
            alt={apartment.name}
            fill
            sizes="(max-width: 768px) 100vw, 36rem"
            className="object-cover"
          />
        </div>
      )}
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>{apartment?.name ?? "Reservation deposit"}</CardTitle>
            {apartment?.location && (
              <CardDescription>{apartment.location}</CardDescription>
            )}
          </div>
          <Badge
            variant={
              status === "used"
                ? "default"
                : status === "declined" || status === "expired"
                  ? "destructive"
                  : "secondary"
            }
          >
            {STATUS_LABELS[status]}
          </Badge>
        </div>
        <CardDescription>
          An agent requested approval to pay this reservation&apos;s deposit.
          Nothing is paid until you sign with your own wallet.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {(checkIn || checkOut) && (
          <p className="text-sm text-muted-foreground">
            {checkIn && <>Check-in {checkIn}</>}
            {checkIn && checkOut && " · "}
            {checkOut && <>Check-out {checkOut}</>}
          </p>
        )}

        <dl className="divide-y rounded-md border">
          {amounts.map(({ label, value, strong }) => (
            <div
              key={label}
              className="flex items-center justify-between px-4 py-3 text-sm"
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd className={strong ? "font-semibold" : undefined}>
                {formatAmount(value, currency)}
              </dd>
            </div>
          ))}
        </dl>

        <p className="text-sm text-muted-foreground">
          {status === "expired" || expiryPassed
            ? `Expired ${formatDateTime(approval.expires_at)}`
            : `Expires ${formatDateTime(approval.expires_at)}`}
        </p>

        {STATUS_MESSAGES[status] && (
          <p role="status" className="text-sm">
            {STATUS_MESSAGES[status]}
          </p>
        )}

        {shownTxHash && status === "used" && (
          <p className="text-sm text-muted-foreground" title={shownTxHash}>
            Transaction {truncateStellarAddress(shownTxHash, 8, 8)}
          </p>
        )}

        {walletConnected && walletAddress && (
          <p className="text-sm text-muted-foreground" title={walletAddress}>
            Signing wallet: {truncateStellarAddress(walletAddress)}
          </p>
        )}

        {needsWallet && (
          <div
            role="status"
            className="space-y-2 rounded-md border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-100"
          >
            <p>
              {phase === "connect-wallet"
                ? "Connect your Stellar wallet to sign this deposit."
                : "You will sign this deposit with your own Stellar wallet."}
            </p>
            <Button type="button" variant="outline" onClick={onConnectWallet}>
              Connect wallet
            </Button>
          </div>
        )}

        {phase === "submitting" && pendingAction === "decline" && (
          <p role="status" className="text-sm text-muted-foreground">
            Declining…
          </p>
        )}

        <WalletSigningStatus
          phase={signingPhase}
          action="Approving deposit"
          error={error}
          onRetry={onRetry}
        />

        {phase === "failed" && errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
      </CardContent>

      {(isPending || status === "approved") && (
        <CardFooter className="flex flex-wrap gap-3">
          <Button type="button" onClick={onApprove} disabled={busy}>
            {isPending
              ? "Approve — sign with your wallet"
              : "Sign deposit with your wallet"}
          </Button>
          {isPending && (
            <Button
              type="button"
              variant="outline"
              onClick={onDecline}
              disabled={busy}
            >
              Decline
            </Button>
          )}
        </CardFooter>
      )}
    </Card>
  );
}
