import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ApprovalStatusView } from "@/features/agent-payments/components/ApprovalStatusView";
import { APPROVALS_PATH } from "@/features/agent-payments/components/AgentActivityView";
import {
  DEMO_AGENT_WALLET,
  DEMO_APPROVAL_REQUESTS,
  getDemoApprovalRequest,
} from "@/features/agent-payments/data/demo";
import { formatUsdc } from "@/features/agent-payments/model/format";

export const metadata: Metadata = {
  title: "Approve the deposit",
  description: "Review and approve or decline a deposit your assistant asked for.",
};

interface ApprovalPageProps {
  params: Promise<{ id: string }>;
}

export default async function ApprovalPage({ params }: ApprovalPageProps) {
  const { id } = await params;
  const request = getDemoApprovalRequest(id);

  if (!request) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-10">
        <h1 className="text-xl font-semibold">Approval not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          There is no approval request with the id {id}. It may have already
          been handled.
        </p>
        <Link
          href={APPROVALS_PATH}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to approvals
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:py-8">
      <Link
        href={APPROVALS_PATH}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All approvals
      </Link>

      <ApprovalStatusView
        request={request}
        payerWallet={DEMO_AGENT_WALLET.address}
      />

      <p className="text-xs text-muted-foreground">
        Demo data: this screen is wired to the fixture in
        src/features/agent-payments/data/demo.ts until the agent service is
        live. Nothing here signs, sends or saves anything.
      </p>
    </main>
  );
}

/** Only the demo requests have a page; anything else is a 404. */
export function generateStaticParams() {
  return DEMO_APPROVAL_REQUESTS.map((request) => ({ id: request.id })).concat([
    { id: "issue-653-approval" },
    { id: "issue-653-approval-expired" },
  ]);
}
