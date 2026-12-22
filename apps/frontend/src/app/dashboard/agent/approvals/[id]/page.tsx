import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { APPROVALS_PATH } from "@/features/agent-payments/components/AgentActivityView";
import { ApprovalStatusView } from "@/features/agent-payments/components/ApprovalStatusView";
import { GuestSignedApprovalView } from "@/features/agent-payments/components/GuestSignedApprovalView";
import {
  DEMO_AGENT_WALLET,
  DEMO_APPROVAL_REQUESTS,
  getDemoApprovalRequest,
} from "@/features/agent-payments/data/demo";

export const metadata: Metadata = {
  title: "Approve the deposit",
  description: "Review and approve or decline a deposit your assistant asked for.",
};

interface ApprovalPageProps {
  params: Promise<{ id: string }>;
}

/**
 * One route serves both approval screens that landed on this path: demo
 * fixture ids (#653) render the demo status view, and every other id is a
 * live approval request the guest signs with their own wallet (#652/#655).
 * Unknown live ids surface the API error in the guest-signed view instead of
 * a static 404, since only the API knows which approval ids exist.
 */
export default async function ApprovalPage({ params }: ApprovalPageProps) {
  const { id } = await params;
  const demoRequest = getDemoApprovalRequest(id);

  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:py-8">
      <Link
        href={APPROVALS_PATH}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All approvals
      </Link>

      {demoRequest ? (
        <>
          <ApprovalStatusView
            request={demoRequest}
            payerWallet={DEMO_AGENT_WALLET.address}
          />
          <p className="text-xs text-muted-foreground">
            Demo data: this screen is wired to the fixture in
            src/features/agent-payments/data/demo.ts. Nothing here signs,
            sends or saves anything.
          </p>
        </>
      ) : (
        <GuestSignedApprovalView id={id} />
      )}
    </main>
  );
}

/** The demo requests are prerendered; live approval ids render on demand. */
export function generateStaticParams() {
  return DEMO_APPROVAL_REQUESTS.map((request) => ({ id: request.id })).concat([
    { id: "issue-653-approval" },
    { id: "issue-653-approval-expired" },
  ]);
}
