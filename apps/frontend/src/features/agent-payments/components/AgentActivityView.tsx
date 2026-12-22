import Link from "next/link";
import { ArrowRight, Bot, ShieldCheck } from "lucide-react";
import { DemoBadge } from "@/components/ui/demo-badge";
import { formatUsdc } from "../model/format";
import type { AgentActivity } from "../model/types";
import { AgentWalletCard } from "./AgentWalletCard";
import { BudgetMeter } from "./BudgetMeter";
import { PaidCallsTable } from "./PaidCallsTable";

export const APPROVALS_PATH = "/dashboard/agent/approvals";

export function AgentActivityView({ activity }: { activity: AgentActivity }) {
  const { wallet, budget, payments, approvals } = activity;
  const pending = approvals.filter((approval) => approval.status === "pending");

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Assistant activity
          </h1>
          <DemoBadge />
        </div>
        <p className="max-w-2xl text-sm text-muted-foreground">
          What your travel assistant has paid for with USDC, and anything
          waiting on your approval. Property checks are paid per call over
          x402; deposit holds go through the merchant payment protocol.
        </p>
      </header>

      {wallet ? (
        <AgentWalletCard wallet={wallet} />
      ) : (
        <div className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted-foreground">
          Your assistant does not have a wallet yet. Once one is created, its
          address and payments appear here.
        </div>
      )}

      <section
        aria-labelledby="budget-heading"
        className="rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <h2
          id="budget-heading"
          className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"
        >
          <Bot className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          Session budget
        </h2>
        <BudgetMeter spent={budget.spent} limit={budget.limit} />
        <p className="mt-3 text-xs text-muted-foreground">
          The assistant stops paying once the session budget is used, and it
          cannot go past {formatUsdc(budget.limit)} without you raising it.
        </p>
      </section>

      <section aria-labelledby="approvals-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="approvals-heading"
            className="text-sm font-semibold text-foreground"
          >
            Waiting on you
          </h2>
          <Link
            href={APPROVALS_PATH}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            All approvals
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {pending.length === 0 ? (
          <p className="rounded-2xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            Nothing to approve. Your assistant will ask before it pays a
            deposit.
          </p>
        ) : (
          <ul className="space-y-2">
            {pending.map((approval) => (
              <li key={approval.id}>
                <Link
                  href={`${APPROVALS_PATH}/${approval.id}`}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">
                      {approval.apartment.name}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Approve {formatUsdc(approval.deposit)} of{" "}
                      {formatUsdc(approval.total)}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Review
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="paid-calls-heading" className="space-y-3">
        <h2
          id="paid-calls-heading"
          className="text-sm font-semibold text-foreground"
        >
          Paid calls
        </h2>
        <PaidCallsTable payments={payments} wallet={wallet ?? {
          address: "",
          network: "stellar:testnet",
        }} />
      </section>
    </div>
  );
}
