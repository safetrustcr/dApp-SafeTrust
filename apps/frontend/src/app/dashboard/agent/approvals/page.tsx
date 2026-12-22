import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DemoBadge } from "@/components/ui/demo-badge";
import { APPROVALS_PATH } from "@/features/agent-payments/components/AgentActivityView";
import { DEMO_APPROVAL_REQUESTS } from "@/features/agent-payments/data/demo";
import { formatUsdc } from "@/features/agent-payments/model/format";

export const metadata: Metadata = {
  title: "Approvals",
};

const STATUS_LABEL = {
  pending: "Waiting on you",
  approved: "Approved",
  declined: "Declined",
  expired: "Expired",
  used: "Used",
} as const;

/** Index of deposit approvals your assistant asked for. */
export default function ApprovalsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:py-8">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Approvals</h1>
          <DemoBadge />
        </div>
        <p className="text-sm text-muted-foreground">
          Every deposit your assistant asked to pay, and where each one stands.
        </p>
      </header>

      <ul className="space-y-2">
        {DEMO_APPROVAL_REQUESTS.map((request) => (
          <li key={request.id}>
            <Link
              href={`${APPROVALS_PATH}/${request.id}`}
              className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">
                  {request.apartment.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {STATUS_LABEL[request.status]} · deposit{" "}
                  {formatUsdc(request.deposit)} of {formatUsdc(request.total)}
                </span>
              </span>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
