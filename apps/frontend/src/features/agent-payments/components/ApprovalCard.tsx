"use client";

import * as React from "react";
import NextImage from "next/image";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  XCircle,
} from "lucide-react";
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
import { DemoBadge } from "@/components/ui/demo-badge";
import { Image } from "@/components/ui/image";
import type {
  AgentApproval,
  AgentApprovalAmount,
  AgentApprovalStatus,
} from "@/lib/api/agent-approvals";
import { cn, truncateStellarAddress } from "@/lib/utils";

import { formatUsdc, shortAddress } from "../model/format";
import type { ApprovalPhase, ApprovalRequest } from "../model/types";
import type {
  ApproveDepositAction,
  ApproveDepositPhase,
} from "../use-approve-deposit";

/**
 * Two approval cards share this module after the demo screens (#653) and the
 * real guest-signed flow (#652/#655) landed on the same path: the demo card
 * renders fixture data, the guest-signed card drives the live API/wallet
 * flow. `ApprovalCard` dispatches on the prop shape so existing callers of
 * either card keep working.
 */
export type GuestSignedApprovalCardProps = {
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

export function GuestSignedApprovalCard({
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
}: GuestSignedApprovalCardProps) {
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

export interface DemoApprovalCardProps {
  request: ApprovalRequest;
  phase: ApprovalPhase;
  /** "14:32" while the window is open, "Expired" once it closed. */
  countdownLabel: string;
  isExpired: boolean;
  /** Stellar account the assistant would pay from, truncated for display. */
  payerWallet: string;
  onApprove: () => void;
  onDecline: () => void;
  /** Callback ref for the Decline button; focus returns here after the dialog. */
  declineButtonRef?: (element: HTMLButtonElement | null) => void;
  /** Callback ref for the Approve button; focus returns here after a replay. */
  approveButtonRef?: (element: HTMLButtonElement | null) => void;
  /**
   * Callback ref for the settling message. Confirming a decline unmounts the
   * Decline button, so focus has to move somewhere that still exists.
   */
  settledRef?: (element: HTMLDivElement | null) => void;
  className?: string;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const FALLBACK_IMAGE = "/img/hotel/hotel1.jpg";
const DAY_MS = 86_400_000;

/**
 * Formats an ISO date or timestamp as "Jan 14" without depending on the
 * runtime locale.
 */
export function formatStayDate(isoDate: string): string {
  const [datePart = ""] = isoDate.split("T");
  const [, month, day] = datePart.split("-");
  const monthLabel = MONTHS[Number(month) - 1] ?? month;
  return `${monthLabel} ${Number(day)}`;
}

/** Whole nights between two ISO timestamps; 0 when either date is unreadable. */
export function nightsBetween(checkIn: string, checkOut: string): number {
  const start = Date.parse(checkIn);
  const end = Date.parse(checkOut);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - start) / DAY_MS));
}

export function DemoApprovalCard({
  request,
  phase,
  countdownLabel,
  isExpired,
  payerWallet,
  onApprove,
  onDecline,
  declineButtonRef,
  approveButtonRef,
  settledRef,
  className,
}: DemoApprovalCardProps) {
  const { apartment } = request;
  const isPending = phase === "pending";
  const isApproving = phase === "approving";
  const nights = nightsBetween(request.checkIn, request.checkOut);
  const deposit = formatUsdc(request.deposit);
  const heading =
    phase === "approved"
      ? "Deposit approved"
      : phase === "declined"
        ? "Request declined"
        : isExpired
          ? "This request expired"
          : "Approve the deposit";

  return (
    <section
      aria-labelledby="approval-heading"
      className={cn(
        "overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm",
        className,
      )}
    >
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-6">
        <div className="relative h-40 w-full shrink-0 overflow-hidden rounded-xl sm:h-32 sm:w-40">
          <NextImage
            src={apartment.imageUrl ?? FALLBACK_IMAGE}
            alt=""
            fill
            sizes="(min-width: 640px) 10rem, 100vw"
            className="object-cover"
            priority={false}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="approval-heading"
              className="text-lg font-semibold tracking-tight"
            >
              {heading}
            </h2>
            <DemoBadge />
          </div>

          <div>
            <p className="font-medium text-foreground">{apartment.name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {apartment.location}
            </p>
          </div>

          <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <div className="flex items-center gap-1.5">
              <CalendarDays
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <dt className="sr-only">Dates</dt>
              <dd>
                {formatStayDate(request.checkIn)} to{" "}
                {formatStayDate(request.checkOut)}
                {nights > 0 && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({nights} {nights === 1 ? "night" : "nights"})
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="border-t border-border bg-muted/40 p-4 sm:p-6">
        <dl className="grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Deposit now</dt>
            <dd className="mt-0.5 text-base font-semibold text-foreground">
              {deposit}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Remaining</dt>
            <dd className="mt-0.5 text-sm">{formatUsdc(request.remaining)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Total stay</dt>
            <dd className="mt-0.5 text-sm">{formatUsdc(request.total)}</dd>
          </div>
        </dl>

        <p className="mt-3 text-xs text-muted-foreground">
          Your assistant would pay {deposit} from {shortAddress(payerWallet)}{" "}
          to hold the reservation. Nothing else moves without you.
        </p>
      </div>

      <div className="space-y-3 p-4 pt-0 sm:p-6 sm:pt-0">
        {isPending && (
          <p
            className={cn(
              "flex items-center gap-1.5 text-xs",
              isExpired ? "text-destructive" : "text-muted-foreground",
            )}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {isExpired
              ? "The window closed before this was approved. Ask your assistant for a new request."
              : countdownLabel
                ? `Expires in ${countdownLabel}`
                : "Checking the time left"}
          </p>
        )}

        {isPending && (
          <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
            <Button
              ref={approveButtonRef}
              type="button"
              className="h-11 w-full sm:w-auto sm:min-w-40"
              onClick={onApprove}
              disabled={isExpired || isApproving}
              aria-describedby={isExpired ? "approval-expired-note" : undefined}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Approve deposit
            </Button>
            <Button
              ref={declineButtonRef}
              type="button"
              variant="outline"
              className="h-11 w-full sm:w-auto"
              onClick={onDecline}
              disabled={isApproving}
            >
              Decline
            </Button>
          </div>
        )}

        {/* tabIndex -1: focus lands here programmatically after Approve or
            Decline, so the outcome is announced and not silently swapped in. */}
        {phase === "approved" && (
          <div
            ref={settledRef}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div className="text-sm">
              <p className="font-medium text-foreground">
                Deposit approved, demo only
              </p>
              <p className="mt-0.5 text-muted-foreground">
                Your assistant can now hold {apartment.name} for {deposit}. No
                funds moved and nothing was saved.
              </p>
            </div>
          </div>
        )}

        {phase === "declined" && (
          <div
            ref={settledRef}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <XCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="text-sm">
              <p className="font-medium text-foreground">Declined, demo only</p>
              <p className="mt-0.5 text-muted-foreground">
                Your assistant was told not to pay. The hold is released and
                nothing was charged.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export type ApprovalCardProps =
  | GuestSignedApprovalCardProps
  | DemoApprovalCardProps;

export function ApprovalCard(props: ApprovalCardProps) {
  return "approval" in props ? (
    <GuestSignedApprovalCard {...props} />
  ) : (
    <DemoApprovalCard {...props} />
  );
}
