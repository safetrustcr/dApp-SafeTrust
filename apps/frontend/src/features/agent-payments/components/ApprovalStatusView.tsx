"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApprovalCard } from "./ApprovalCard";
import { DeclineDialog } from "./DeclineDialog";
import { useApprovalDemo } from "../hooks/useApprovalDemo";
import type { ApprovalRequest } from "../model/types";

export interface ApprovalStatusViewProps {
  request: ApprovalRequest;
  /** Wallet the demo says the deposit would come from. */
  payerWallet: string;
  className?: string;
}

/**
 * The interactive half of the approval screen: state machine, countdown,
 * waiting state and the decline confirmation. The route stays a server
 * component and hands the resolved request to this view.
 */
export function ApprovalStatusView({
  request,
  payerWallet,
  className,
}: ApprovalStatusViewProps) {
  const {
    phase,
    countdownLabel,
    isExpired,
    isConfirmingDecline,
    canApprove,
    approve,
    requestDecline,
    cancelDecline,
    confirmDecline,
    reset,
  } = useApprovalDemo(request);

  // Focus targets are held as elements, not ref objects: the buttons unmount
  // when the request settles, so the nodes have to come from React's callback
  // refs rather than from a stale `.current`.
  const [declineButton, setDeclineButton] = React.useState<HTMLButtonElement | null>(null);
  const [approveButton, setApproveButton] = React.useState<HTMLButtonElement | null>(null);
  const [settled, setSettled] = React.useState<HTMLDivElement | null>(null);
  const [approvingStatus, setApprovingStatus] = React.useState<HTMLDivElement | null>(null);
  const [expiredNote, setExpiredNote] = React.useState<HTMLParagraphElement | null>(null);
  const wasConfirming = React.useRef(false);
  const wasApproving = React.useRef(false);
  const wasSettled = React.useRef(false);

  const isSettled = phase === "approved" || phase === "declined";

  // Both buttons are gone once the request settles, so focus moves to the
  // outcome message instead of falling back to <body>.
  React.useEffect(() => {
    if (phase === "approved" || phase === "declined") {
      settled?.focus();
    }
  }, [phase, settled]);

  // Approving unmounts the Approve button that was just activated, so focus
  // moves to the waiting state and the pause is announced from a real element.
  React.useEffect(() => {
    if (phase === "approving") {
      approvingStatus?.focus();
    }
  }, [phase, approvingStatus]);

  // The demo pause can outlast the window, which returns the phase to pending
  // with the buttons still unmounted. Focus the expired note for that
  // transition only; a fixture that was already expired on load must not steal
  // focus. The note's own tabIndex makes it a valid target.
  React.useEffect(() => {
    if (wasApproving.current && phase === "pending" && isExpired) {
      expiredNote?.focus();
    }
    wasApproving.current = phase === "approving";
  }, [phase, isExpired, expiredNote]);

  // "Run the demo again" unmounts itself. Focus returns to Approve so a
  // keyboard user restarts from the card instead of <body>.
  React.useEffect(() => {
    if (wasSettled.current && phase === "pending" && !isExpired) {
      approveButton?.focus();
    }
    wasSettled.current = isSettled;
  }, [phase, isExpired, isSettled, approveButton]);

  // Escape or "Keep request" closes the dialog; the trigger takes focus back
  // so the keyboard user is not dropped at the top of the page.
  React.useEffect(() => {
    if (wasConfirming.current && !isConfirmingDecline) {
      declineButton?.focus();
    }
    wasConfirming.current = isConfirmingDecline;
  }, [isConfirmingDecline, declineButton]);

  return (
    <div className={className}>
      <ApprovalCard
        request={request}
        phase={phase}
        countdownLabel={countdownLabel}
        isExpired={isExpired}
        payerWallet={payerWallet}
        onApprove={approve}
        onDecline={requestDecline}
        declineButtonRef={setDeclineButton}
        approveButtonRef={setApproveButton}
        settledRef={setSettled}
      />

      {phase === "approving" && (
        <div
          ref={setApprovingStatus}
          role="status"
          aria-live="polite"
          tabIndex={-1}
          className="mt-4 flex items-start gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4"
        >
          <Loader2
            className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary"
            aria-hidden="true"
          />
          <div className="text-sm">
            <p className="font-medium text-foreground">Approving the deposit</p>
            <p className="mt-0.5 text-muted-foreground">
              Demo only: no wallet is connected, so nothing is signed, sent or
              charged. This is a fixed pause of about a second.
            </p>
          </div>
        </div>
      )}

      {isSettled && (
        <Button
          type="button"
          variant="ghost"
          className="mt-2 h-11 w-full sm:w-auto"
          onClick={reset}
        >
          Run the demo again
        </Button>
      )}

      {!canApprove && phase === "pending" && isExpired && (
        <p
          ref={setExpiredNote}
          id="approval-expired-note"
          role="status"
          // Focus target after an approval attempt ends past the deadline.
          tabIndex={-1}
          className="mt-3 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Nothing was paid. Expired requests cannot be approved.
        </p>
      )}

      <DeclineDialog
        open={isConfirmingDecline}
        stayName={request.apartment.name}
        onClose={cancelDecline}
        onConfirm={confirmDecline}
      />
    </div>
  );
}
